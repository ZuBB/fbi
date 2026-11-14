import type { Sale, SaleGroup } from './sale-rounds.js';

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
  // In the mine: start each round when it is due. Once the player is back:
  // cast once with `р`, then the closing rounds.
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
  // The player cast once after this trip's return; the closing rounds follow.
  castAfterReturn: boolean;
};

const STAGES = new Set<string>(Object.values(Stage));

export const INITIAL_MEMORY: ActiveMiningMemory = {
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
export const withDefaults = (
  memory: ActiveMiningMemory,
): ActiveMiningMemory => ({
  ...INITIAL_MEMORY,
  ...memory,
});

// An unknown stage, such as an older version's, starts over ashore.
export const stageOf = (memory: ActiveMiningMemory): Stage => {
  if (!STAGES.has(memory.stage)) {
    return Stage.Ashore;
  }

  return memory.stage === Stage.Sell && memory.sales.length === 0
    ? Stage.Trip
    : memory.stage;
};
