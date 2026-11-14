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
import {
  INITIAL_MEMORY,
  Stage,
  stageOf,
  withDefaults,
  type ActiveMiningMemory,
} from './stages.js';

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

// Fishing answers that mean "not yet"; the world says when to try again.
const FISHING_POSTPONED = new Set([
  CommandOutcome.RodNotReady,
  CommandOutcome.InMine,
  CommandOutcome.InMeadow,
]);

const AT_SEA_ALARM =
  '🚨 The player is AT SEA in the middle of active mining. Something ' +
  'else sailed the boat; the drill stops instead of mining from it.';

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

// Once the player is back, one cast comes before the closing rounds.
const castStep = (world: PlayerWorld, now: Date): Step =>
  world.cooldowns.fishing > now
    ? wait('Rod cooldown', world.cooldowns.fishing)
    : command(FishingCommands.FISHING, 'Cast once the trip is over');

const tripStep: StageStep = (world, memory, now) => {
  if (!inMine(world) && !memory.castAfterReturn) {
    return castStep(world, now);
  }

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
          castAfterReturn: false,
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
        castAfterReturn: false,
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

// A cast the rod or the trip put off is tried again; any other answer counts.
const afterCast: StageResult = (memory, result) => {
  const cast =
    result.ok ||
    (result.reason === ResultReason.Refused &&
      result.outcome !== null &&
      !FISHING_POSTPONED.has(result.outcome));

  return cast ? { ...memory, castAfterReturn: true } : memory;
};

const afterTrip: StageResult = (memory, result, world) =>
  result.command === FishingCommands.FISHING
    ? afterCast(memory, result, world)
    : afterCount(memory, result, world);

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
  [Stage.Trip]: afterTrip,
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
// note is sold. Once the player is back, it casts once with `р`, and then each
// group gets one closing round: regular, seeds, then extended. Stopping cuts
// the trip short.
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
