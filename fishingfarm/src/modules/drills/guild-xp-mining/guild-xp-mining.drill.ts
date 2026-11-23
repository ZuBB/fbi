import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  type InventoryItem,
  type PlayerWorld,
} from '../../world/world.types.js';
import {
  command,
  DrillKind,
  fail,
  wait,
  type Drill,
  type Failure,
  type Step,
} from '../drill.js';
import { isAtSea } from '../place.js';
import {
  booked,
  nextSaleFrom,
  salesOf,
  SaleGroup,
  turnAfter,
  unsoldOf,
  type Sale,
  type Unsold,
} from './sales.js';

type Activity = ResourcesCommands.Dig | ResourcesCommands.Gather;

export enum Stage {
  // Before the loop: back ashore if at sea, otherwise like Fish.
  // TODO: the routine needs at least 40 free inventory slots for its hauls;
  // this stage should make that space before the first trip.
  Ashore = 'ashore',
  Fish = 'fish',
  Activity = 'activity',
  Inventory = 'inventory',
  Sell = 'sell',
}

export type GuildXpMiningMemory = {
  stage: Stage;
  // The activity of the next round.
  activity: Activity;
  // Activities this run started.
  rounds: number;
  // When this run's latest trip started; only a later return is its haul.
  tripStartedAt: string | null;
  // What the finished trip brought back, until the next trip starts.
  haul: InventoryItem[];
  // What trips brought back and nothing has sold yet, a sale whose message
  // got no answer included.
  unsold: Unsold[];
  // The group whose turn this round is; null before any trip ended.
  group: SaleGroup | null;
  // What this round still sells, in order.
  sales: Sale[];
  // No sale goes out before then while the player is away.
  nextSaleAt: string | null;
  // Items the market refused; they are kept from then on.
  unsellable: string[];
};

type Outcome = GuildXpMiningMemory | Failure;

type StageStep = (
  world: PlayerWorld,
  memory: GuildXpMiningMemory,
  now: Date,
) => Step;

type StageResult = (
  memory: GuildXpMiningMemory,
  result: CommandResult,
  world: PlayerWorld,
) => Outcome;

const INITIAL_MEMORY: GuildXpMiningMemory = {
  stage: Stage.Ashore,
  activity: ResourcesCommands.Dig,
  rounds: 0,
  tripStartedAt: null,
  haul: [],
  unsold: [],
  group: null,
  sales: [],
  nextSaleAt: null,
  unsellable: [],
};

const NEXT_ACTIVITY: Record<Activity, Activity> = {
  [ResourcesCommands.Dig]: ResourcesCommands.Gather,
  [ResourcesCommands.Gather]: ResourcesCommands.Dig,
};

// Fishing answers that mean "not yet"; the world says when to try again.
const FISHING_POSTPONED = new Set([
  CommandOutcome.RodNotReady,
  CommandOutcome.InMine,
  CommandOutcome.InMeadow,
]);

// Sales the game never answered: not sent, lost on the way, or no reply.
const UNANSWERED_SALES = new Set([
  ResultReason.NotSent,
  ResultReason.Uncertain,
  ResultReason.Timeout,
]);

const STAGES = new Set<string>(Object.values(Stage));

const AT_SEA_ALARM =
  '🚨 The player is AT SEA in the middle of guild XP mining. Something ' +
  'else sailed the boat; the drill stops instead of fishing from it.';

// Runs saved by an older version get defaults for the fields they lack.
const withDefaults = (memory: GuildXpMiningMemory): GuildXpMiningMemory => ({
  ...INITIAL_MEMORY,
  ...memory,
});

// An unknown stage, such as an older version's, starts over ashore.
const stageOf = (memory: GuildXpMiningMemory): Stage => {
  if (!STAGES.has(memory.stage)) {
    return Stage.Ashore;
  }

  return memory.stage === Stage.Sell && memory.sales.length === 0
    ? Stage.Fish
    : memory.stage;
};

// The haul of the trip that just ended, if this run started that trip.
const haulOf = (
  memory: GuildXpMiningMemory,
  world: PlayerWorld,
): InventoryItem[] => {
  const { haul } = world;

  if (!memory.tripStartedAt || !haul) {
    return [];
  }

  return haul.observedAt.getTime() > Date.parse(memory.tripStartedAt)
    ? haul.value
    : [];
};

const awayStep = (world: PlayerWorld): Step | null =>
  world.occupation
    ? wait(`Finishing ${world.occupation.kind}`, world.occupation.endsAt)
    : null;

const fishStep = (world: PlayerWorld, now: Date): Step => {
  if (world.cooldowns.fishing > now) {
    return wait('Rod cooldown', world.cooldowns.fishing);
  }

  return command(FishingCommands.FISHING, 'Fish before the activity');
};

const activityStep = (
  world: PlayerWorld,
  memory: GuildXpMiningMemory,
  now: Date,
): Step => {
  const readyAt = world.cooldowns.of(memory.activity);

  return readyAt > now
    ? wait(`Waiting for ${memory.activity}`, readyAt)
    : command(memory.activity, `Round ${memory.rounds + 1}`);
};

// Sales go out one per gap while the player is away; once the player is
// back, the rest go at once so the next trip is not held up.
const sellStep = (
  world: PlayerWorld,
  memory: GuildXpMiningMemory,
  now: Date,
): Step => {
  const [sale] = memory.sales;
  const backAt = world.occupation?.endsAt;

  if (backAt && memory.nextSaleAt) {
    const nextSaleAt = new Date(memory.nextSaleAt);
    const until = nextSaleAt < backAt ? nextSaleAt : backAt;

    if (until > now) {
      return wait('Pacing the sales', until);
    }
  }

  return command(
    {
      command: ResourcesCommands.Sell,
      args: [sale.name.toLowerCase(), String(sale.quantity)],
    },
    `Sell ${sale.quantity} ${sale.name}`,
  );
};

const afterFishing: StageResult = (memory, result, world) => {
  const fished =
    result.ok ||
    (result.reason === ResultReason.Refused &&
      result.outcome !== null &&
      !FISHING_POSTPONED.has(result.outcome));

  if (result.command !== FishingCommands.FISHING || !fished) {
    return memory;
  }

  // The player is back, so the return that ended the trip is in the world.
  return { ...memory, stage: Stage.Activity, haul: haulOf(memory, world) };
};

const afterActivity: StageResult = (memory, result, world) => {
  if (result.command !== memory.activity || !result.ok) {
    return memory;
  }

  // This run has started `rounds` trips, and the latest one just ended.
  const group = turnAfter(memory.rounds);
  const unsold = booked(
    memory.unsold,
    unsoldOf(memory.haul, memory.unsellable),
  );
  const due = unsold.some((item): boolean => item.group === group);

  return {
    ...memory,
    stage: due ? Stage.Inventory : Stage.Fish,
    activity: NEXT_ACTIVITY[memory.activity],
    rounds: memory.rounds + 1,
    tripStartedAt: result.observedAt ?? world.now.toISOString(),
    haul: [],
    unsold,
    group,
  };
};

// The group's goods leave the unsold ones: what the inventory no longer
// holds was sold or used by hand. An unreadable inventory sells nothing and
// keeps them for the group's next turn.
const afterInventory: StageResult = (memory, result, world) => {
  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  if (!world.inventory) {
    return { ...memory, stage: Stage.Sell, sales: [] };
  }

  const due = (item: Unsold): boolean => item.group === memory.group;
  const sales = salesOf(
    memory.unsold.filter(due),
    world.inventory.value,
    memory.unsellable,
  );

  return {
    ...memory,
    stage: Stage.Sell,
    unsold: memory.unsold.filter((item): boolean => !due(item)),
    sales,
    nextSaleAt: nextSaleFrom(world.now),
  };
};

// Twitch drops a message now and then without the game ever seeing it; such
// a sale waits for its group's next turn instead of being forgotten. A refusal
// means the inventory changed by hand, and an ambiguous answer is a sale that
// most likely went through, so neither is tried again.
const afterSale: StageResult = (memory, result, world) => {
  const [sale, ...rest] = memory.sales;

  if (result.command !== ResourcesCommands.Sell || !sale) {
    return memory;
  }

  const unanswered = !result.ok && UNANSWERED_SALES.has(result.reason);
  const refusedItem =
    !result.ok && result.outcome === CommandOutcome.UnknownGoods;
  const group = memory.group ?? SaleGroup.Extended;

  return {
    ...memory,
    stage: Stage.Sell,
    sales: rest,
    nextSaleAt: nextSaleFrom(world.now),
    unsold: unanswered
      ? booked(memory.unsold, [{ ...sale, group }])
      : memory.unsold,
    unsellable: refusedItem
      ? [...memory.unsellable, sale.id]
      : memory.unsellable,
  };
};

// The inventory and the market answer while the player is away.
const LOOP_STEPS: Record<Stage, StageStep> = {
  [Stage.Ashore]: (world, _memory, now) =>
    awayStep(world) ?? fishStep(world, now),
  [Stage.Fish]: (world, _memory, now) =>
    awayStep(world) ?? fishStep(world, now),
  [Stage.Activity]: (world, memory, now) =>
    awayStep(world) ?? activityStep(world, memory, now),
  [Stage.Inventory]: () =>
    command(ResourcesCommands.Inventory, 'See what is left to sell'),
  [Stage.Sell]: sellStep,
};

const AFTER: Record<Stage, StageResult> = {
  [Stage.Ashore]: afterFishing,
  [Stage.Fish]: afterFishing,
  [Stage.Activity]: afterActivity,
  [Stage.Inventory]: afterInventory,
  [Stage.Sell]: afterSale,
};

const loopStep: StageStep = (world, memory, now) => {
  const stage = stageOf(memory);

  if (isAtSea(world)) {
    return stage === Stage.Ashore
      ? command(FishingCommands.RETURN, 'The routine runs ashore')
      : fail(AT_SEA_ALARM);
  }

  return LOOP_STEPS[stage](world, memory, now);
};

// Before the loop: return ashore if at sea. Each round then fishes, starts the
// next activity, and while the player is away sells one group of what trips
// brought back. The groups take turns, one per trip back: extended prestige
// goods after the first mine trip, meadow goods after the meadow trip, mine
// goods after the next mine trip, seeds after the next meadow trip, and over
// again. A round with nothing of its group to sell skips `інв`. Sales go out
// one every 30 seconds while the player is away. The inventory keeps up to
// three worms as bait and one flint. Stopping cuts a trip to the mine or the
// meadow short, and leaves what is unsold in the inventory.
export const guildXpMiningDrill: Drill<GuildXpMiningMemory> = {
  id: 'guild-xp-mining',
  name: 'Guild XP mining',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,
  stop: [ResourcesCommands.Stop],

  loop: ({ world, memory, now }) =>
    world.location
      ? loopStep(world, withDefaults(memory), now)
      : wait('Location not observed yet'),

  onResult: (memory, result, world) => {
    const current = withDefaults(memory);

    return AFTER[stageOf(current)](current, result, world);
  },
};
