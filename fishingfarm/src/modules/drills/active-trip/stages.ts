import type { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import type { CommandResult } from '../../command-slot/command-result.js';
import type {
  CurrentLocation,
  GoodsCategory,
  PlayerWorld,
} from '../../world/world.types.js';
import type { Failure, Step } from '../drill.js';
import {
  dueRound,
  type Round,
  type Sale,
  type SaleGroup,
} from './sale-rounds.js';

// What sets one active trip drill apart from another.
export type ActiveTripConfig = Readonly<{
  id: string;
  name: string;
  // Sends the player away for TRIP_MINUTES.
  activity: ResourcesCommands.Dig | ResourcesCommands.Gather;
  // Where the trip keeps the player.
  place: CurrentLocation.Mine | CurrentLocation.Meadow;
  // The catalog category the regular group sells.
  regular: GoodsCategory.Mine | GoodsCategory.Meadow;
  // The tool that rests after each trip, as step reasons name it.
  tool: string;
}>;

export enum Stage {
  // Before the loop: back ashore if at sea, otherwise like Depart.
  // TODO: the game does not let a player with a full inventory into the mine
  // or the meadow; for now the inventory is taken to have room.
  Ashore = 'ashore',
  // Wait out the tool's rest, then go away for TRIP_MINUTES.
  Depart = 'depart',
  // Note the inventory the trip starts with, and learn the player's extended
  // prestige level from the profile when the world does not know it.
  Snapshot = 'snapshot',
  // Away: start each round when it is due. Once the player is back: cast
  // once with `р`, then the closing rounds.
  Trip = 'trip',
  Sell = 'sell',
}

export type ActiveTripMemory = {
  stage: Stage;
  // When this run's current trip started; null between trips.
  tripStartedAt: string | null;
  // Goods counts when the trip started. A count only ever goes down, so goods
  // used up by hand do not hide later gains.
  baseline: Record<string, number>;
  // When each group's next round is due while the player is away.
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
  // The player cast once after this trip's return; the closing rounds follow.
  castAfterReturn: boolean;
};

export type StageStep = (
  trip: ActiveTripConfig,
  world: PlayerWorld,
  memory: ActiveTripMemory,
  now: Date,
) => Step;

export type StageResult = (
  trip: ActiveTripConfig,
  memory: ActiveTripMemory,
  result: CommandResult,
  world: PlayerWorld,
) => ActiveTripMemory | Failure;

export const TRIP_MINUTES = 120;

const STAGES = new Set<string>(Object.values(Stage));

export const INITIAL_MEMORY: ActiveTripMemory = {
  stage: Stage.Ashore,
  tripStartedAt: null,
  baseline: {},
  dueAt: null,
  round: null,
  closing: null,
  sales: [],
  unsellable: [],
  profileAsked: false,
  castAfterReturn: false,
};

// Runs saved by an older version get defaults for the fields they lack.
export const withDefaults = (memory: ActiveTripMemory): ActiveTripMemory => ({
  ...INITIAL_MEMORY,
  ...memory,
});

// An unknown stage, such as an older version's, starts over ashore.
export const stageOf = (memory: ActiveTripMemory): Stage => {
  if (!STAGES.has(memory.stage)) {
    return Stage.Ashore;
  }

  return memory.stage === Stage.Sell && memory.sales.length === 0
    ? Stage.Trip
    : memory.stage;
};

export const isAway = (trip: ActiveTripConfig, world: PlayerWorld): boolean =>
  world.location?.value === trip.place;

export const roundOf = (
  trip: ActiveTripConfig,
  memory: ActiveTripMemory,
  world: PlayerWorld,
): Round | null =>
  dueRound(memory.dueAt, memory.closing, isAway(trip, world), world.now);

// 0 below extended prestige, and while the profile is unknown.
export const extendedPrestigeOf = (world: PlayerWorld): number =>
  world.profile?.value.extendedPrestigeLevel ?? 0;
