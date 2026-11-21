import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  EXPEDITION_LEVEL,
  expeditionById,
} from '../../../shared/protocol/expeditions.js';
import {
  ExpeditionStatus,
  type ExpeditionState,
  type PlayerWorld,
  type ProfileFact,
} from '../../world/world.types.js';
import {
  command,
  DrillKind,
  wait,
  type Drill,
  type DrillContext,
  type Step,
} from '../drill.js';
import { shoreErrand, type ShoreErrand } from '../shore-errand.js';
import {
  describeTarget,
  lacking,
  nextLevelNeeds,
  pickExpedition,
  saleFor,
  TARGET_FACTOR,
  type Needs,
} from './goods.js';
import {
  dateOf,
  INITIAL_MEMORY,
  later,
  voidedNote,
  type ExpeditioningMemory,
} from './memory.js';
import { afterResult } from './results.js';

type Context = DrillContext<ExpeditioningMemory>;

// What the loop decided, and whether it is shore work.
type Next = { step: Step; ashore: boolean };

// What every decision past the level works from.
type Situation = {
  world: PlayerWorld;
  memory: ExpeditioningMemory;
  now: Date;
  profile: ProfileFact;
  needs: Needs | null;
  // Appended to every wait reason: the target and any lost haul.
  note: string;
};

// Room kept free before a harvest: the most seen in one is 6 goods.
const KEEP_FREE = 10;
// A read of the room is trusted this long before a harvest.
const SPACE_FRESH_MINUTES = 2;
const SPACE_FRESH_MS = SPACE_FRESH_MINUTES * MILLISECONDS_PER_MINUTE;
// With nothing to sell, the room is read again this long after.
const NOTHING_TO_SELL_MINUTES = 30;
const NOTHING_TO_SELL_MS = NOTHING_TO_SELL_MINUTES * MILLISECONDS_PER_MINUTE;
const EXPEDITION = 'The expedition';

const anywhere = (step: Step): Next => ({ step, ashore: false });

const titleOf = (state: ExpeditionState): string =>
  (state.expedition ? expeditionById(state.expedition)?.title : null) ??
  EXPEDITION;

// '; level 11 goods 3×: 💎Кристал Джунглів 4/9', and any lost haul.
const noteOf = (
  world: PlayerWorld,
  memory: ExpeditioningMemory,
  needs: Needs | null,
  next: number,
): string => {
  const target = needs
    ? `; level ${next} goods ${TARGET_FACTOR}×: ${describeTarget(needs, world.inventory?.value ?? [])}`
    : '';

  return `${target}${voidedNote(memory)}`;
};

// Harvests only with room for the most one has brought, selling first.
const collectStep = (situation: Situation, title: string): Step => {
  const { world, memory, now, profile, needs, note } = situation;
  const space = world.inventorySpace;

  if (
    !space ||
    memory.recount ||
    later(space.observedAt, SPACE_FRESH_MS) < now
  ) {
    return command(
      ResourcesCommands.Inventory,
      `Check the room before collecting ${title}`,
    );
  }

  const { used, total } = space.value;
  const free = total - used;

  if (free >= KEEP_FREE) {
    return command(
      ExpeditionCommands.COLLECT,
      `Collect ${title}: ${free} free`,
    );
  }

  const sale = saleFor(world.inventory?.value ?? [], KEEP_FREE - free, {
    extendedPrestigeLevel: profile.extendedPrestigeLevel,
    keep: needs,
    refused: memory.refusedSales,
  });

  if (sale) {
    return command(
      {
        command: ResourcesCommands.Sell,
        args: [sale.name.toLowerCase(), String(sale.quantity)],
      },
      `Sell ${sale.quantity} ${sale.name}: ${free} free, ${KEEP_FREE} kept before collecting ${title}`,
    );
  }

  return wait(
    `Inventory ${used}/${total} and nothing to sell; ${title} waits${note}`,
    later(space.observedAt, NOTHING_TO_SELL_MS),
  );
};

// The inventory is read after every harvest, so the target sees the loot,
// and before the first count.
const countStep = (world: PlayerWorld, state: ExpeditionState): Step | null => {
  const inventory = world.inventory;

  if (!inventory) {
    return command(ResourcesCommands.Inventory, 'Count the goods');
  }

  return state.collectedAt !== null && inventory.observedAt < state.collectedAt
    ? command(ResourcesCommands.Inventory, 'See what the expedition brought')
    : null;
};

// None out: count the goods, and launch while the target lacks anything,
// once the cooldown is over.
const idleStep = (situation: Situation, state: ExpeditionState): Next => {
  const { world, now, profile, needs, note } = situation;
  const next = profile.level + 1;

  if (!needs) {
    return anywhere(
      wait(
        profile.extendedPrestigeLevel > 0
          ? `What level ${next} needs after an extended prestige is unknown: type !рівень by hand while a good is still missing${note}`
          : `No expedition goods are known for level ${next}${note}`,
      ),
    );
  }

  const count = countStep(world, state);

  if (count) {
    return anywhere(count);
  }

  const missing = lacking(needs, world.inventory?.value ?? []);
  const expedition = pickExpedition(profile, missing);

  if (missing.size === 0) {
    return anywhere(wait(`Enough for level ${next}${note}`));
  }

  if (!expedition) {
    return anywhere(wait(`No open expedition brings what is lacking${note}`));
  }

  if (state.cooldownUntil && state.cooldownUntil > now) {
    return anywhere(
      wait(`Cooldown, then ${expedition.title}${note}`, state.cooldownUntil),
    );
  }

  return {
    step: command(
      { command: ExpeditionCommands.LAUNCH, args: [expedition.arg] },
      `Launch ${expedition.title}${note}`,
    ),
    ashore: true,
  };
};

const stateStep = (situation: Situation, state: ExpeditionState): Next => {
  const title = titleOf(state);

  if (
    state.status === ExpeditionStatus.Out &&
    state.endsAt &&
    state.endsAt > situation.now
  ) {
    return anywhere(wait(`${title} is out${situation.note}`, state.endsAt));
  }

  return state.status === ExpeditionStatus.Idle
    ? idleStep(situation, state)
    : anywhere(collectStep(situation, title));
};

// The level must be known before anything else; a miss backs off first. The
// world carries the level forward through level-ups and prestiges, and
// Intelligence asks the profile again when it may be out of date.
const profileStep = (context: Context): Step | null => {
  const { world, memory, now } = context;
  const retryAt = dateOf(memory.retryAt);
  const { profile } = world;

  if (retryAt && retryAt > now) {
    return wait(
      `No usable answer to ${memory.missed}; asking again${voidedNote(memory)}`,
      retryAt,
    );
  }

  if (!profile) {
    return command(ProfileCommands.PROFILE, 'Read the level');
  }

  return profile.value.level < EXPEDITION_LEVEL
    ? wait(
        `Expeditions open at level ${EXPEDITION_LEVEL}; the player is level ${profile.value.level}`,
      )
    : null;
};

const nextOf = (context: Context): Next => {
  const { world, memory, now } = context;
  const asked = profileStep(context);
  const { profile, expedition } = world;

  if (asked || !profile) {
    return anywhere(asked ?? wait('Reading the level'));
  }

  // Whether one is out, also after a launch that may have gone out.
  if (!expedition || memory.launchUnsure) {
    return anywhere(
      command(
        ExpeditionCommands.STATUS,
        expedition ? 'Check whether the launch went out' : 'Check for one out',
      ),
    );
  }

  const needs = nextLevelNeeds(world);

  return stateStep(
    {
      world,
      memory,
      now,
      profile: profile.value,
      needs,
      note: noteOf(world, memory, needs, profile.value.level + 1),
    },
    expedition.value,
  );
};

// Only the launch is shore work, and never urgent: it goes out ashore with no
// trip under way, and at sea it waits for the next landing. Everything else
// goes out wherever the player is: the game collects at sea and in the mine.
const errand = (context: Context): ShoreErrand => {
  const { step, ashore } = nextOf(context);

  return ashore
    ? shoreErrand(context.world, step, { now: context.now })
    : { step, claims: false };
};

// From level 10, keeps an unseen teammate on expeditions until three times
// what the next level needs is in the inventory, then rests until a level-up
// sets a new target. Launches ashore once the 30-minute cooldown allows,
// waits the trip out, and collects wherever the player is, with 10 items of
// room kept free first, since a full inventory voids the harvest.
export const expeditioningDrill: Drill<ExpeditioningMemory> = {
  id: 'expeditioning',
  name: 'Expeditioning',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,

  claimsAvatar: (context: Context) => errand(context).claims,

  loop: (context: Context) => errand(context).step,

  onResult: afterResult,
};
