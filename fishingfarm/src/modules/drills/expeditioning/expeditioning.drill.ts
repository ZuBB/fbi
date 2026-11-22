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
  type Fact,
  type LevelGoods,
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
  describeNeeds,
  heldBy,
  lacking,
  pickExpedition,
  saleFor,
  type Held,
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

// What every decision past the questions works from.
type Situation = {
  world: PlayerWorld;
  memory: ExpeditioningMemory;
  now: Date;
  profile: ProfileFact;
  // The `рівень` reply about the next level, while it is fresh.
  reply: Fact<LevelGoods> | null;
  // Appended to every wait reason: the level's goods and any lost haul.
  note: string;
};

// The last level `рівень` raises; past it comes the extended prestige.
const LAST_LEVEL = 15;
const EXTENDED_PRESTIGE_XP = 128_000;
// Room kept free before a harvest: the most seen in one is 6 goods.
const KEEP_FREE = 10;
// A read of the room is trusted this long before a harvest.
const SPACE_FRESH_MINUTES = 2;
const SPACE_FRESH_MS = SPACE_FRESH_MINUTES * MILLISECONDS_PER_MINUTE;
// With nothing to sell, the room is read again this long after.
const NOTHING_TO_SELL_MINUTES = 30;
const NOTHING_TO_SELL_MS = NOTHING_TO_SELL_MINUTES * MILLISECONDS_PER_MINUTE;
// A `рівень` reply is asked again after this: XP comes in all the time, and a
// long inventory lists only icons, so the reply is the surest count.
const LEVEL_RECHECK_MINUTES = 60;
const LEVEL_RECHECK_MS = LEVEL_RECHECK_MINUTES * MILLISECONDS_PER_MINUTE;
const EXPEDITION = 'The expedition';
const UNKNOWN = 'unknown';

const anywhere = (step: Step): Next => ({ step, ashore: false });

const titleOf = (state: ExpeditionState): string =>
  (state.expedition ? expeditionById(state.expedition)?.title : null) ??
  EXPEDITION;

// The latest `рівень` reply, while it is about a level still ahead and less
// than an hour old.
const freshReply = (
  world: PlayerWorld,
  profile: ProfileFact,
  now: Date,
): Fact<LevelGoods> | null => {
  const reply = world.levelGoods;

  return reply &&
    reply.value.level > profile.level &&
    later(reply.observedAt, LEVEL_RECHECK_MS) > now
    ? reply
    : null;
};

const heldOf = (situation: Situation): Held | null =>
  situation.reply ? heldBy(situation.reply, situation.world.inventory) : null;

// '; level 11: 💎Кристал Джунглів 2/3', and any lost haul.
const noteOf = (
  world: PlayerWorld,
  memory: ExpeditioningMemory,
  reply: Fact<LevelGoods> | null,
): string => {
  const goods = reply
    ? `; level ${reply.value.level}: ${describeNeeds(reply.value.need, heldBy(reply, world.inventory))}`
    : '';

  return `${goods}${voidedNote(memory)}`;
};

// Harvests only with room for the most one has brought, selling first.
const collectStep = (situation: Situation, title: string): Step => {
  const { world, memory, now, profile, reply, note } = situation;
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
    keep: reply?.value.need ?? null,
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

// The goods are in: `рівень` buys the level once the XP is there too. A reply
// that came after the goods and still names the level means the XP is short:
// it waits for the XP the world sees, or the hourly ask.
const levelUpStep = (situation: Situation, reply: Fact<LevelGoods>): Step => {
  const { world, profile, note } = situation;
  const { level, xp } = reply.value;
  const inventory = world.inventory;

  if (inventory && inventory.observedAt > reply.observedAt) {
    return command(ProfileCommands.LEVEL, `Level up to ${level}`);
  }

  if (xp && profile.xp !== null && profile.xp >= xp.need) {
    return command(
      ProfileCommands.LEVEL,
      `Level up to ${level}: the XP is there`,
    );
  }

  return wait(
    xp
      ? `Level ${level} waits for XP: ${profile.xp ?? xp.have}/${xp.need}${note}`
      : `Level ${level} has its goods but was not raised${note}`,
    later(reply.observedAt, LEVEL_RECHECK_MS),
  );
};

// Level 15 is as far as `рівень` goes; 128,000 XP then opens the extended
// prestige, which the drill leaves to the player.
const lastLevelStep = (profile: ProfileFact, note: string): Step =>
  profile.xp !== null && profile.xp >= EXTENDED_PRESTIGE_XP
    ? wait(
        `Level ${LAST_LEVEL} and ${profile.xp} XP: ready for the extended prestige${note}`,
      )
    : wait(
        `Level ${LAST_LEVEL}: the extended prestige needs ${EXTENDED_PRESTIGE_XP} XP, the player has ${profile.xp ?? UNKNOWN}${note}`,
      );

// What `рівень` and the inventory must say before the goods are counted:
// what the next level needs, and what the last harvest brought.
const askStep = (situation: Situation, state: ExpeditionState): Step | null => {
  const { world, profile, reply } = situation;
  const inventory = world.inventory;

  if (!reply) {
    return command(
      ProfileCommands.LEVEL,
      `Ask what level ${profile.level + 1} needs`,
    );
  }

  return state.collectedAt !== null &&
    (!inventory || inventory.observedAt < state.collectedAt)
    ? command(ResourcesCommands.Inventory, 'See what the expedition brought')
    : null;
};

// None out: learn what the next level needs, gather it by expedition, then
// buy the level.
const idleStep = (situation: Situation, state: ExpeditionState): Next => {
  const { now, profile, reply, note } = situation;
  const held = heldOf(situation);

  if (profile.level >= LAST_LEVEL) {
    return anywhere(lastLevelStep(profile, note));
  }

  const asked = askStep(situation, state);

  if (asked || !reply || !held) {
    return anywhere(asked ?? wait('Reading what the level needs'));
  }

  const missing = lacking(reply.value.need, held);
  const expedition = pickExpedition(profile, missing);

  if (missing.size === 0) {
    return anywhere(levelUpStep(situation, reply));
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

  const reply = freshReply(world, profile.value, now);

  return stateStep(
    {
      world,
      memory,
      now,
      profile: profile.value,
      reply,
      note: noteOf(world, memory, reply),
    },
    expedition.value,
  );
};

// Only the launch is shore work, and never urgent: it goes out ashore with no
// trip under way, and at sea it waits for the next landing. Everything else
// goes out wherever the player is: the game collects at sea and in the mine,
// and answers `рівень` anywhere.
const errand = (context: Context): ShoreErrand => {
  const { step, ashore } = nextOf(context);

  return ashore
    ? shoreErrand(context.world, step, { now: context.now })
    : { step, claims: false };
};

// Levels a player from 10 to 15 by expedition: asks `рівень` what the next
// level needs, sends expeditions for the goods it lacks, and asks `рівень`
// again once they are in, which buys the level when the XP is there too. XP is
// not its concern: short of it, the drill waits and asks again hourly. At
// level 15 it rests; 128,000 XP opens the extended prestige, which it leaves
// to the player. Launches go out ashore once the 30-minute cooldown allows;
// harvests go in wherever the player is, with 10 items of room kept free
// first, since a full inventory voids them.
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
