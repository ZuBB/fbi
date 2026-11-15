import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { ResultReason } from '../../command-slot/command-result.js';
import type { PlayerWorld } from '../../world/world.types.js';
import {
  CLOSING_ORDER,
  countsOf,
  firstDueAt,
  lowered,
  nextDueAt,
  salesOf,
} from './sale-rounds.js';
import {
  extendedPrestigeOf,
  isAway,
  roundOf,
  Stage,
  type ActiveTripMemory,
  type StageResult,
} from './stages.js';

// A trip the game may have started even though no clean answer came back.
const DEPARTURE_MAYBE_STARTED = new Set([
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

// After the last closing round the trip is over and the next one starts.
const finishRound = (
  memory: ActiveTripMemory,
  world: PlayerWorld,
): ActiveTripMemory => {
  const ended = { ...memory, round: null, sales: [] };

  if (memory.closing) {
    const rest = memory.closing.slice(1);

    return rest.length > 0
      ? { ...ended, stage: Stage.Trip, closing: rest }
      : {
          ...ended,
          stage: Stage.Depart,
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

// A departure with no clean answer may still have sent the player away; the
// snapshot that follows checks where the player is.
const afterDepart: StageResult = (trip, memory, result, world) => {
  if (result.command !== trip.activity) {
    return memory;
  }

  const started =
    result.ok ||
    result.outcome === CommandOutcome.AlreadyBusy ||
    DEPARTURE_MAYBE_STARTED.has(result.reason);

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

const afterSnapshot: StageResult = (trip, memory, result, world) => {
  if (result.command === ProfileCommands.PROFILE) {
    return { ...memory, profileAsked: true };
  }

  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  if (!isAway(trip, world)) {
    return { ...memory, stage: Stage.Depart, tripStartedAt: null };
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
const afterCount: StageResult = (trip, memory, result, world) => {
  if (result.command !== ResourcesCommands.Inventory || !result.ok) {
    return memory;
  }

  const round = roundOf(trip, memory, world);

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
    trip.regular,
  );
  const next: ActiveTripMemory = {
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
const afterSale: StageResult = (_trip, memory, result, world) => {
  const [sale, ...rest] = memory.sales;

  if (result.command !== ResourcesCommands.Sell || !sale) {
    return memory;
  }

  const refusedItem =
    !result.ok && result.outcome === CommandOutcome.UnknownGoods;
  const next: ActiveTripMemory = {
    ...memory,
    sales: rest,
    unsellable: refusedItem
      ? [...memory.unsellable, sale.id]
      : memory.unsellable,
  };

  return rest.length > 0 ? next : finishRound(next, world);
};

// A cast the rod or the trip put off is tried again; any other answer counts.
const afterCast: StageResult = (_trip, memory, result) => {
  const cast =
    result.ok ||
    (result.reason === ResultReason.Refused &&
      result.outcome !== null &&
      !FISHING_POSTPONED.has(result.outcome));

  return cast ? { ...memory, castAfterReturn: true } : memory;
};

const afterTrip: StageResult = (trip, memory, result, world) =>
  result.command === FishingCommands.FISHING
    ? afterCast(trip, memory, result, world)
    : afterCount(trip, memory, result, world);

export const AFTER: Record<Stage, StageResult> = {
  [Stage.Ashore]: afterDepart,
  [Stage.Depart]: afterDepart,
  [Stage.Snapshot]: afterSnapshot,
  [Stage.Trip]: afterTrip,
  [Stage.Sell]: afterSale,
};
