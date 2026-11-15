import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { CurrentLocation, type PlayerWorld } from '../../world/world.types.js';
import { command, fail, wait, type Step } from '../drill.js';
import { SaleGroup, type Sale } from './sale-rounds.js';
import {
  isAway,
  roundOf,
  Stage,
  stageOf,
  TRIP_MINUTES,
  type ActiveTripConfig,
  type StageStep,
} from './stages.js';

const AT_SEA_REASON =
  'Something else sailed the boat; the drill stops instead of going on.';

const atSeaAlarm = (trip: ActiveTripConfig): string =>
  `🚨 The player is AT SEA in the middle of ${trip.name.toLowerCase()}. ${AT_SEA_REASON}`;

const awayStep = (world: PlayerWorld): Step | null =>
  world.occupation
    ? wait(`Finishing ${world.occupation.kind}`, world.occupation.endsAt)
    : null;

const departStep: StageStep = (trip, world, _memory, now) => {
  const readyAt = world.cooldowns.of(trip.activity);

  if (readyAt > now) {
    return wait(`${trip.tool} cooldown`, readyAt);
  }

  return command(
    { command: trip.activity, args: [String(TRIP_MINUTES)] },
    `Go away for ${TRIP_MINUTES} minutes`,
  );
};

// Once the player is back, one cast comes before the closing rounds.
const castStep = (world: PlayerWorld, now: Date): Step =>
  world.cooldowns.fishing > now
    ? wait('Rod cooldown', world.cooldowns.fishing)
    : command(FishingCommands.FISHING, 'Cast once the trip is over');

const tripStep: StageStep = (trip, world, memory, now) => {
  if (!isAway(trip, world) && !memory.castAfterReturn) {
    return castStep(world, now);
  }

  const round = roundOf(trip, memory, world);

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
    'Away until the next round',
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

// The inventory and the market answer while the player is away.
const LOOP_STEPS: Record<Stage, StageStep> = {
  [Stage.Ashore]: (trip, world, memory, now) =>
    awayStep(world) ?? departStep(trip, world, memory, now),
  [Stage.Depart]: (trip, world, memory, now) =>
    awayStep(world) ?? departStep(trip, world, memory, now),
  [Stage.Snapshot]: (_trip, world, memory) =>
    !world.profile && !memory.profileAsked
      ? command(ProfileCommands.PROFILE, 'Learn the extended prestige level')
      : command(ResourcesCommands.Inventory, 'Note what the trip starts with'),
  [Stage.Trip]: tripStep,
  [Stage.Sell]: (_trip, _world, memory) => sellStep(memory.sales),
};

export const loopStep: StageStep = (trip, world, memory, now) => {
  const stage = stageOf(memory);

  if (world.location?.value === CurrentLocation.Sea) {
    return stage === Stage.Ashore
      ? command(FishingCommands.RETURN, 'The routine runs ashore')
      : fail(atSeaAlarm(trip));
  }

  return LOOP_STEPS[stage](trip, world, memory, now);
};
