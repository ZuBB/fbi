import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  EXPEDITION_LEVEL,
  ExpeditioningGoal,
  expeditionById,
  type Expedition,
  type ExpeditioningOptions,
} from '../../../shared/protocol/expeditions.js';
import {
  ExpeditionStatus,
  type ExpeditionState,
  type PlayerWorld,
  type ProfileFact,
} from '../../world/world.types.js';
import {
  command,
  done,
  DrillKind,
  fail,
  isFailure,
  wait,
  type Drill,
  type DrillContext,
  type Step,
} from '../drill.js';
import { shoreErrand, type ShoreErrand } from '../shore-errand.js';
import {
  describeLacking,
  isOpen,
  lacking,
  nextLevelNeeds,
  pickExpedition,
  saleFor,
  type Needs,
} from './goods.js';
import {
  dateOf,
  later,
  memoryFor,
  progressNote,
  type ExpeditioningMemory,
} from './memory.js';
import { DEFAULT_OPTIONS, parseOptions } from './options.js';
import { afterResult } from './results.js';

type Context = DrillContext<ExpeditioningMemory>;

// What the loop decided, and whether it is shore work.
type Next = { step: Step; ashore: boolean };

// What every decision past the profile works from.
type Situation = {
  world: PlayerWorld;
  memory: ExpeditioningMemory;
  now: Date;
  profile: ProfileFact;
  needs: Needs | null;
  // Appended to every wait reason.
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

// A launch cannot wait for the next landing: the player is brought back.
const urgent = (): boolean => true;

const anywhere = (step: Step): Next => ({ step, ashore: false });

const titleOf = (state: ExpeditionState): string =>
  (state.expedition ? expeditionById(state.expedition)?.title : null) ??
  EXPEDITION;

// Fails the run when it can never get anywhere.
const blocked = (
  profile: ProfileFact,
  options: ExpeditioningOptions,
  needs: Needs | null,
): Step | null => {
  const named = options.expedition ? expeditionById(options.expedition) : null;
  const next = profile.level + 1;

  if (profile.level < EXPEDITION_LEVEL) {
    return fail(
      `Expeditions open at level ${EXPEDITION_LEVEL}; the player is level ${profile.level}`,
    );
  }

  if (named && named.extendedPrestige > profile.extendedPrestigeLevel) {
    return fail(`${named.title} needs an extended prestige`);
  }

  if (named && !isOpen(named, profile)) {
    return fail(
      `${named.title} opens at level ${named.level}; the player is level ${profile.level}`,
    );
  }

  if (options.until.kind !== ExpeditioningGoal.NextLevel || needs) {
    return null;
  }

  return profile.extendedPrestigeLevel > 0
    ? fail(
        `What level ${next} needs after an extended prestige is unknown: type !рівень by hand while a good is still missing, or pick another goal`,
      )
    : fail(`The guide lists no expedition goods for level ${next}`);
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
      `Collect ${title}: ${free} free${note}`,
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

// What the choice says about the next level's goods.
const purpose = (
  expedition: Expedition,
  missing: ReadonlyMap<string, number>,
): string => {
  if (missing.size === 0) {
    return '';
  }

  return expedition.loot.some((id): boolean => missing.has(id))
    ? `: the next level lacks ${describeLacking(missing)}`
    : `: it brings none of what the next level lacks (${describeLacking(missing)}); those must come from elsewhere`;
};

const goalReached = (
  memory: ExpeditioningMemory,
  needs: Needs | null,
  missing: ReadonlyMap<string, number>,
): boolean => {
  const { until } = memory.options;

  switch (until.kind) {
    case ExpeditioningGoal.NextLevel:
      return needs !== null && missing.size === 0;
    case ExpeditioningGoal.Count:
      return memory.collected >= until.count;
    default:
      return false;
  }
};

// The inventory is read after every harvest, so the goal and the choice see
// the loot, and before the first choice that depends on it.
const countStep = (
  world: PlayerWorld,
  state: ExpeditionState,
  needs: Needs | null,
): Step | null => {
  const inventory = world.inventory;

  if (inventory) {
    return state.collectedAt !== null &&
      inventory.observedAt < state.collectedAt
      ? command(ResourcesCommands.Inventory, 'See what the expedition brought')
      : null;
  }

  return needs
    ? command(ResourcesCommands.Inventory, 'Count what the next level needs')
    : null;
};

// None out: count the goods, check the goal, then launch once the cooldown
// is over.
const idleStep = (situation: Situation, state: ExpeditionState): Next => {
  const { world, memory, now, profile, needs, note } = situation;
  const inventory = world.inventory;
  const count = countStep(world, state, needs);

  if (count) {
    return anywhere(count);
  }

  const missing = needs ? lacking(needs, inventory?.value ?? []) : new Map();

  if (goalReached(memory, needs, missing)) {
    return anywhere(done());
  }

  const expedition = memory.options.expedition
    ? expeditionById(memory.options.expedition)
    : pickExpedition(profile, missing);

  if (!expedition) {
    return anywhere(fail('No expedition is open to the player'));
  }

  const why = purpose(expedition, missing);

  if (state.cooldownUntil && state.cooldownUntil > now) {
    return anywhere(
      wait(
        `Cooldown, then ${expedition.title}${why}${note}`,
        state.cooldownUntil,
      ),
    );
  }

  return {
    step: command(
      { command: ExpeditionCommands.LAUNCH, args: [expedition.arg] },
      `Launch ${expedition.title}${why}`,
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

// The level must be known before anything else; a miss backs off first.
const profileStep = (context: Context): Step | null => {
  const { world, memory, now } = context;
  const retryAt = dateOf(memory.retryAt);
  const { profile } = world;

  if (retryAt && retryAt > now) {
    return wait(
      `No usable answer to ${memory.missed}; asking again${progressNote(memory)}`,
      retryAt,
    );
  }

  if (!profile || world.stale.profile) {
    return command(
      ProfileCommands.PROFILE,
      profile ? 'Read the level after a level-up' : 'Read the level',
    );
  }

  return null;
};

const nextOf = (context: Context): Next => {
  const { world, memory, now } = context;
  const asked = profileStep(context);
  const { profile, expedition } = world;

  if (asked || !profile) {
    return anywhere(asked ?? wait('Reading the level'));
  }

  const needs = nextLevelNeeds(world);
  const stop = blocked(profile.value, memory.options, needs);

  if (stop) {
    return anywhere(stop);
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

  return stateStep(
    {
      world,
      memory,
      now,
      profile: profile.value,
      needs,
      note: progressNote(memory),
    },
    expedition.value,
  );
};

// Only the launch is shore work; it is urgent, so at sea the player is
// brought back once the cooldown is over. Everything else goes out wherever
// the player is: the game collects at sea and in the mine too.
const errand = (context: Context): ShoreErrand => {
  const { step, ashore } = nextOf(context);

  return ashore
    ? shoreErrand(context.world, step, { now: context.now, urgent })
    : { step, claims: false };
};

// Keeps an unseen teammate on expeditions from level 10: launches one ashore
// as soon as the 30-minute cooldown allows, waits it out, and collects its
// loot wherever the player is, with 10 items of room kept free first, since a
// full inventory voids the harvest. Started by hand with the expedition (or
// the drill's pick) and how long to go on; see ExpeditioningOptions.
export const expeditioningDrill: Drill<ExpeditioningMemory> = {
  id: 'expeditioning',
  name: 'Expeditioning',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: memoryFor(DEFAULT_OPTIONS),

  configure: (options: unknown) => {
    const parsed = parseOptions(options);

    return isFailure(parsed) ? parsed : memoryFor(parsed);
  },

  claimsAvatar: (context: Context) => errand(context).claims,

  loop: (context: Context) => errand(context).step,

  onResult: afterResult,
};
