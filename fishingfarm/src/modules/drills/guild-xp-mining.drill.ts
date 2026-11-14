import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import {
  ResultReason,
  type CommandResult,
} from '../command-slot/command-result.js';
import {
  CurrentLocation,
  type InventoryItem,
  type PlayerWorld,
} from '../world/world.types.js';
import {
  command,
  DrillKind,
  fail,
  wait,
  type Drill,
  type Failure,
  type Step,
} from './drill.js';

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

export type Sale = {
  id: string;
  name: string;
  quantity: number;
};

export type GuildXpMiningMemory = {
  stage: Stage;
  // The activity of the next round.
  activity: Activity;
  // Activities this run started.
  rounds: number;
  // When this run's latest trip started; only a later return is its haul.
  tripStartedAt: string | null;
  // What the finished trip brought back, until the inventory is checked.
  haul: InventoryItem[];
  // What this round still sells, in order.
  sales: Sale[];
  // Sales whose message got no answer; the next round sells them again.
  leftover: Sale[];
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
  sales: [],
  leftover: [],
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

// Worms are bait: with one in the inventory a cast cannot come back empty.
const BAIT_KEPT = 3;
const FLINT_KEPT = 1;
// How many of these goods the inventory keeps while the drill runs; trips
// bring them in like any other goods, but only the surplus is sold.
const KEPT: Record<string, number> = {
  worm: BAIT_KEPT,
  flint: FLINT_KEPT,
};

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

const countsOf = (
  items: Pick<InventoryItem, 'id' | 'quantity'>[],
): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const item of items) {
    counts.set(item.id, (counts.get(item.id) ?? 0) + item.quantity);
  }

  return counts;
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

// Only what trips brought and is not sold yet, never more than the inventory
// still holds, and never the worms and flint it keeps.
const salesOf = (
  memory: GuildXpMiningMemory,
  inventory: InventoryItem[],
): Sale[] => {
  const unsold = [...memory.leftover, ...memory.haul];
  const held = countsOf(inventory);
  const names = new Map(
    unsold.map((item): [string, string] => [item.id, item.name]),
  );

  return [...countsOf(unsold)].flatMap(([id, brought]): Sale[] => {
    const owned = held.get(id) ?? 0;
    const spare = owned - (KEPT[id] ?? 0);
    const quantity = Math.min(brought, spare);

    if (quantity <= 0 || memory.unsellable.includes(id)) {
      return [];
    }

    return [{ id, name: names.get(id) ?? id, quantity }];
  });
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

const sellStep = ([sale]: Sale[]): Step =>
  command(
    {
      command: ResourcesCommands.Sell,
      args: [sale.name.toLowerCase(), String(sale.quantity)],
    },
    `Sell ${sale.quantity} ${sale.name}`,
  );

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

  const unsold = memory.haul.length + memory.leftover.length;

  return {
    ...memory,
    stage: unsold > 0 ? Stage.Inventory : Stage.Fish,
    activity: NEXT_ACTIVITY[memory.activity],
    rounds: memory.rounds + 1,
    tripStartedAt: result.observedAt ?? world.now.toISOString(),
  };
};

// An unreadable inventory sells nothing; the haul stays in the inventory.
const afterInventory: StageResult = (memory, result, world) => {
  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  const sales = world.inventory ? salesOf(memory, world.inventory.value) : [];

  return { ...memory, stage: Stage.Sell, haul: [], leftover: [], sales };
};

// Twitch drops a message now and then without the game ever seeing it; such
// a sale is kept for the next round instead of being forgotten. A refusal
// means the inventory changed by hand, and an ambiguous answer is a sale that
// most likely went through, so neither is tried again.
const afterSale: StageResult = (memory, result) => {
  const [sale, ...rest] = memory.sales;

  if (result.command !== ResourcesCommands.Sell || !sale) {
    return memory;
  }

  const unanswered = !result.ok && UNANSWERED_SALES.has(result.reason);
  const refusedItem =
    !result.ok && result.outcome === CommandOutcome.UnknownGoods;

  return {
    ...memory,
    stage: Stage.Sell,
    sales: rest,
    leftover: unanswered ? [...memory.leftover, sale] : memory.leftover,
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
    command(ResourcesCommands.Inventory, 'See what the trip brought'),
  [Stage.Sell]: (_world, memory) => sellStep(memory.sales),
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

  if (world.location?.value === CurrentLocation.Sea) {
    return stage === Stage.Ashore
      ? command(FishingCommands.RETURN, 'The routine runs ashore')
      : fail(AT_SEA_ALARM);
  }

  return LOOP_STEPS[stage](world, memory, now);
};

// Before the loop: return ashore if at sea. Each round then fishes, starts the
// next activity, and while the player is away sells what the previous trip
// brought back, plus any sale an earlier round could not get through. The
// inventory keeps up to three worms as bait and one flint. Stopping cuts a
// trip to the mine or the meadow short.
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
