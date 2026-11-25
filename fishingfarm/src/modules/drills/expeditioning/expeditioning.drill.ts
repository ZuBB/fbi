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
import {
  shoreErrand,
  type ShoreErrand,
  type Urgency,
} from '../shore-errand.js';
import {
  heldBy,
  lacking,
  pickExpedition,
  saleFor,
  type Held,
} from './goods.js';
import { haulSaleStep } from './haul.js';
import {
  dateOf,
  INITIAL_MEMORY,
  later,
  voidedNote,
  type ExpeditioningMemory,
} from './memory.js';
import {
  freshReply,
  LEVEL_RECHECK_MS,
  noteOf,
  UNREAD_RECHECK_MS,
} from './reply.js';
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
const EXPEDITION = 'The expedition';
const UNKNOWN = 'unknown';

const anywhere = (step: Step): Next => ({ step, ashore: false });

// A launch that is due brings the player back from sea: every minute out
// there is a minute the expedition is not under way.
const launchIsDue: Urgency = (): boolean => true;

const titleOf = (state: ExpeditionState): string =>
  (state.expedition ? expeditionById(state.expedition)?.title : null) ??
  EXPEDITION;

const heldOf = (situation: Situation): Held | null =>
  situation.reply ? heldBy(situation.reply, situation.world.inventory) : null;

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

// What comes before the goods are counted: `рівень` on what the next level
// needs, the inventory on what the last harvest brought, and the sale of what
// it brought that the level does not need.
const askStep = (situation: Situation, state: ExpeditionState): Step | null => {
  const { world, memory, profile, reply, note } = situation;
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
    : haulSaleStep({ memory, state, reply, note });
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

  // Goods the catalog did not know may be lacking too: never take them for in.
  if (missing.size === 0 && reply.value.unread.length > 0) {
    return anywhere(
      wait(
        `Level ${reply.value.level} needs goods the catalog does not know${note}`,
        later(reply.observedAt, UNREAD_RECHECK_MS),
      ),
    );
  }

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

// Only the launch is shore work, and it is urgent: once it is due, a player
// at sea is brought back ashore for it, unless a raid or a sea boss is on.
// The game refuses it at sea and during a trip ('ти зараз зайнятий!'), and a
// trip to the mine or the meadow is never cut short: the launch waits for it.
// Everything else goes out wherever the player is: the game collects at sea
// and in the mine, and answers `рівень` anywhere.
const errand = (context: Context): ShoreErrand => {
  const { step, ashore } = nextOf(context);

  return ashore
    ? shoreErrand(context.world, step, {
        now: context.now,
        urgent: launchIsDue,
      })
    : { step, claims: false };
};

// Levels a player from 10 to 15 by expedition: asks `рівень` what the next
// level needs, sends expeditions for the goods it lacks, and asks `рівень`
// again once they are in, which buys the level when the XP is there too. XP is
// not its concern: short of it, the drill waits and asks again hourly. At
// level 15 it rests; 128,000 XP opens the extended prestige, which it leaves
// to the player. What a harvest brings that the level ahead does not need is
// sold right after it; leftovers of what it needs stay. Launches go out ashore as soon as the 30-minute cooldown
// allows, bringing the player back from sea for them; harvests go in wherever
// the player is, with 10 items of room kept free first, since a full
// inventory voids them.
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
