import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import { CurrentLocation, type PlayerWorld } from '../../world/world.types.js';
import {
  command,
  DrillKind,
  fail,
  wait,
  type Drill,
  type Failure,
  type Step,
} from '../drill.js';
import {
  CLOSING_ORDER,
  countsOf,
  dueRound,
  firstDueAt,
  lowered,
  nextDueAt,
  salesOf,
  SaleGroup,
  type Round,
  type Sale,
} from './sale-rounds.js';

export enum Stage {
  // Before the loop: back ashore if at sea, otherwise like Dig.
  // TODO: the game does not let a player with a full inventory into the mine;
  // for now the inventory is taken to have room.
  Ashore = 'ashore',
  // Wait out the shovel's rest, then go down for TRIP_MINUTES.
  Dig = 'dig',
  // Note the inventory the trip starts with, and learn the player's extended
  // prestige level from the profile when the world does not know it.
  Snapshot = 'snapshot',
  // In the mine: start each round when it is due, and the closing rounds
  // once the player is back.
  Trip = 'trip',
  Sell = 'sell',
}

export type ActiveMiningMemory = {
  stage: Stage;
  // When this run's current trip started; null between trips.
  tripStartedAt: string | null;
  // Goods counts when the trip started. A count only ever goes down, so goods
  // used up by hand do not hide later gains.
  baseline: Record<string, number>;
  // When each group's next round is due while the player is in the mine.
  dueAt: Record<SaleGroup, string> | null;
  // The group whose round is under way.
  round: SaleGroup | null;
  // Closing rounds still ahead, this one first; null until the player is back.
  closing: SaleGroup[] | null;
  // What this round still sells, in order.
  sales: Sale[];
  // Items the market refused; they are kept from then on.
  unsellable: string[];
  // This trip asked for the profile, so an unreadable one is not asked again.
  profileAsked: boolean;
};

type Outcome = ActiveMiningMemory | Failure;

type StageStep = (
  world: PlayerWorld,
  memory: ActiveMiningMemory,
  now: Date,
) => Step;

type StageResult = (
  memory: ActiveMiningMemory,
  result: CommandResult,
  world: PlayerWorld,
) => Outcome;

const TRIP_MINUTES = 120;

// A dig the game may have started even though no clean answer came back.
const DIG_MAYBE_STARTED = new Set([
  ResultReason.Timeout,
  ResultReason.Uncertain,
  ResultReason.Ambiguous,
]);

const STAGES = new Set<string>(Object.values(Stage));

const INITIAL_MEMORY: ActiveMiningMemory = {
  stage: Stage.Ashore,
  tripStartedAt: null,
  baseline: {},
  dueAt: null,
  round: null,
  closing: null,
  sales: [],
  unsellable: [],
  profileAsked: false,
};

const AT_SEA_ALARM =
  '🚨 The player is AT SEA in the middle of active mining. Something ' +
  'else sailed the boat; the drill stops instead of mining from it.';

// Runs saved by an older version get defaults for the fields they lack.
const withDefaults = (memory: ActiveMiningMemory): ActiveMiningMemory => ({
  ...INITIAL_MEMORY,
  ...memory,
});

// An unknown stage, such as an older version's, starts over ashore.
const stageOf = (memory: ActiveMiningMemory): Stage => {
  if (!STAGES.has(memory.stage)) {
    return Stage.Ashore;
  }

  return memory.stage === Stage.Sell && memory.sales.length === 0
    ? Stage.Trip
    : memory.stage;
};

const inMine = (world: PlayerWorld): boolean =>
  world.location?.value === CurrentLocation.Mine;

const roundOf = (
  memory: ActiveMiningMemory,
  world: PlayerWorld,
): Round | null =>
  dueRound(memory.dueAt, memory.closing, inMine(world), world.now);

// 0 below extended prestige, and while the profile is unknown.
const extendedPrestigeOf = (world: PlayerWorld): number =>
  world.profile?.value.extendedPrestigeLevel ?? 0;

const awayStep = (world: PlayerWorld): Step | null =>
  world.occupation
    ? wait(`Finishing ${world.occupation.kind}`, world.occupation.endsAt)
    : null;

const digStep = (world: PlayerWorld, now: Date): Step => {
  const readyAt = world.cooldowns.of(ResourcesCommands.Dig);

  if (readyAt > now) {
    return wait('Shovel cooldown', readyAt);
  }

  return command(
    { command: ResourcesCommands.Dig, args: [String(TRIP_MINUTES)] },
    `Dig for ${TRIP_MINUTES} minutes`,
  );
};

const tripStep: StageStep = (world, memory, now) => {
  const round = roundOf(memory, world);

  if (round) {
    const label = round.closing ? 'Closing round' : 'Round';

    return command(
      ResourcesCommands.Inventory,
      `${label}: count ${round.group} goods`,
    );
  }

  const dueTimes = Object.values(SaleGroup).map((group): number =>
    Date.parse(memory.dueAt?.[group] ?? ''),
  );
  const wakes = [
    ...dueTimes,
    world.occupation?.endsAt.getTime() ?? Number.NaN,
  ].filter((time): boolean => time > now.getTime());

  return wait(
    'Mining until the next round',
    wakes.length > 0 ? new Date(Math.min(...wakes)) : undefined,
  );
};

const sellStep = ([sale]: Sale[]): Step =>
  command(
    {
      command: ResourcesCommands.Sell,
      args: [sale.name.toLowerCase(), String(sale.quantity)],
    },
    `Sell ${sale.quantity} ${sale.name}`,
  );

// After the last closing round the trip is over and the next one is dug.
const finishRound = (
  memory: ActiveMiningMemory,
  world: PlayerWorld,
): ActiveMiningMemory => {
  const ended = { ...memory, round: null, sales: [] };

  if (memory.closing) {
    const rest = memory.closing.slice(1);

    return rest.length > 0
      ? { ...ended, stage: Stage.Trip, closing: rest }
      : {
          ...ended,
          stage: Stage.Dig,
          tripStartedAt: null,
          baseline: {},
          dueAt: null,
          closing: null,
        };
  }

  if (!memory.round || !memory.dueAt || !memory.tripStartedAt) {
    return { ...ended, stage: Stage.Trip };
  }

  const startedAt = Date.parse(memory.tripStartedAt);
  const dueAt = nextDueAt(startedAt, memory.round, world.now);

  return {
    ...ended,
    stage: Stage.Trip,
    dueAt: { ...memory.dueAt, [memory.round]: dueAt.toISOString() },
  };
};

// A dig with no clean answer may still have sent the player down; the
// snapshot that follows checks where the player is.
const afterDig: StageResult = (memory, result, world) => {
  if (result.command !== ResourcesCommands.Dig) {
    return memory;
  }

  const started =
    result.ok ||
    result.outcome === CommandOutcome.AlreadyBusy ||
    DIG_MAYBE_STARTED.has(result.reason);

  return started
    ? {
        ...memory,
        stage: Stage.Snapshot,
        tripStartedAt: result.observedAt ?? world.now.toISOString(),
        profileAsked: false,
      }
    : memory;
};

const afterSnapshot: StageResult = (memory, result, world) => {
  if (result.command === ProfileCommands.PROFILE) {
    return { ...memory, profileAsked: true };
  }

  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  if (!inMine(world)) {
    return { ...memory, stage: Stage.Dig, tripStartedAt: null };
  }

  if (!world.inventory || !memory.tripStartedAt) {
    return memory;
  }

  return {
    ...memory,
    stage: Stage.Trip,
    baseline: Object.fromEntries(countsOf(world.inventory.value)),
    dueAt: firstDueAt(memory.tripStartedAt),
    closing: null,
  };
};

// An unreadable inventory leaves the round to be asked again.
const afterCount: StageResult = (memory, result, world) => {
  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  const round = roundOf(memory, world);

  if (!round || !world.inventory) {
    return memory;
  }

  const items = world.inventory.value;
  const baseline = lowered(memory.baseline, countsOf(items));
  const sales = salesOf(
    round.group,
    items,
    baseline,
    memory.unsellable,
    extendedPrestigeOf(world),
  );
  const next: ActiveMiningMemory = {
    ...memory,
    stage: Stage.Sell,
    baseline,
    round: round.group,
    closing: round.closing ? [...(memory.closing ?? CLOSING_ORDER)] : null,
    sales,
  };

  return sales.length > 0 ? next : finishRound(next, world);
};

// A sale the game never answered stays above the baseline, so the next round
// of its group sells it again. A refusal of the item itself keeps it.
const afterSale: StageResult = (memory, result, world) => {
  const [sale, ...rest] = memory.sales;

  if (result.command !== ResourcesCommands.Sell || !sale) {
    return memory;
  }

  const refusedItem =
    !result.ok && result.outcome === CommandOutcome.UnknownGoods;
  const next: ActiveMiningMemory = {
    ...memory,
    sales: rest,
    unsellable: refusedItem
      ? [...memory.unsellable, sale.id]
      : memory.unsellable,
  };

  return rest.length > 0 ? next : finishRound(next, world);
};

// The inventory and the market answer while the player is in the mine.
const LOOP_STEPS: Record<Stage, StageStep> = {
  [Stage.Ashore]: (world, _memory, now) =>
    awayStep(world) ?? digStep(world, now),
  [Stage.Dig]: (world, _memory, now) => awayStep(world) ?? digStep(world, now),
  [Stage.Snapshot]: (world, memory) =>
    !world.profile && !memory.profileAsked
      ? command(ProfileCommands.PROFILE, 'Learn the extended prestige level')
      : command(ResourcesCommands.Inventory, 'Note what the trip starts with'),
  [Stage.Trip]: tripStep,
  [Stage.Sell]: (_world, memory) => sellStep(memory.sales),
};

const AFTER: Record<Stage, StageResult> = {
  [Stage.Ashore]: afterDig,
  [Stage.Dig]: afterDig,
  [Stage.Snapshot]: afterSnapshot,
  [Stage.Trip]: afterCount,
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

// Before the loop: return ashore if at sea, and let a trip already under way
// finish. Each round then waits out the shovel's rest, digs for two hours and
// notes the inventory. While the player is in the mine, the goods it mints
// are sold in three groups, each on its own clock: the goods of the player's
// extended prestige level every 11 minutes, mine goods every 16, seeds every
// 31. The catalog says which group a good is in. Only what grew beyond the
// note is sold. Once the player is back, each group gets one
// closing round: regular, seeds, then extended. Stopping cuts the trip short.
export const activeMiningDrill: Drill<ActiveMiningMemory> = {
  id: 'active-mining',
  name: 'Active mining',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,
  // TODO: `стоп` keeps only half of what the trip has minted. Sell it first,
  // once drills can run their own steps before the stop list; see
  // docs/sell-before-stop.plan.md.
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
