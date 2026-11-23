import { MILLISECONDS_PER_SECOND } from '../../../shared/constants/time.js';
import { GoodsCategory, type InventoryItem } from '../../world/world.types.js';

// Which goods a sale round sells. Each trip back ends with one group's turn.
export enum SaleGroup {
  // Extended prestige goods, and any good no other group takes.
  Extended = 'extended',
  Meadow = 'meadow',
  Mine = 'mine',
  Seeds = 'seeds',
}

export type Sale = {
  id: string;
  name: string;
  quantity: number;
};

// Goods a trip brought back that wait for their group's turn.
export type Unsold = Sale & { group: SaleGroup };

// Worms are bait: with one in the inventory a cast cannot come back empty.
const BAIT_KEPT = 3;
const FLINT_KEPT = 1;
// How many of these goods the inventory keeps while the drill runs; trips
// bring them in like any other goods, but only the surplus is sold.
const KEPT: Record<string, number> = {
  worm: BAIT_KEPT,
  flint: FLINT_KEPT,
};

// The groups take turns, one per trip back; the first trip is to the mine.
const SALE_TURNS: readonly SaleGroup[] = [
  SaleGroup.Extended,
  SaleGroup.Meadow,
  SaleGroup.Mine,
  SaleGroup.Seeds,
];

const GROUP_OF_CATEGORY: Partial<Record<GoodsCategory, SaleGroup>> = {
  [GoodsCategory.Mine]: SaleGroup.Mine,
  [GoodsCategory.Meadow]: SaleGroup.Meadow,
  [GoodsCategory.Seed]: SaleGroup.Seeds,
};

// While the player is away, a round sends one message per gap at most.
const SALE_GAP_SECONDS = 30;
const SALE_GAP_MS = SALE_GAP_SECONDS * MILLISECONDS_PER_SECOND;

const countsOf = (
  items: Pick<InventoryItem, 'id' | 'quantity'>[],
): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const item of items) {
    counts.set(item.id, (counts.get(item.id) ?? 0) + item.quantity);
  }

  return counts;
};

const groupOf = (category: GoodsCategory | null): SaleGroup =>
  (category && GROUP_OF_CATEGORY[category]) ?? SaleGroup.Extended;

// The group whose turn follows the trip numbered `trip`, counted from one.
export const turnAfter = (trip: number): SaleGroup | null =>
  trip > 0 ? (SALE_TURNS[(trip - 1) % SALE_TURNS.length] ?? null) : null;

// Adds goods to the unsold ones, one entry per item.
export const booked = (unsold: Unsold[], goods: Unsold[]): Unsold[] => {
  const byId = new Map(unsold.map((item): [string, Unsold] => [item.id, item]));

  for (const item of goods) {
    const known = byId.get(item.id);

    byId.set(
      item.id,
      known ? { ...known, quantity: known.quantity + item.quantity } : item,
    );
  }

  return [...byId.values()];
};

// The haul's goods the market takes, each in its group.
export const unsoldOf = (
  haul: InventoryItem[],
  unsellable: string[],
): Unsold[] =>
  haul
    .filter((item): boolean => !unsellable.includes(item.id))
    .map(
      ({ id, name, quantity, category }): Unsold => ({
        id,
        name,
        quantity,
        group: groupOf(category),
      }),
    );

// The group's unsold goods, never more than the inventory still holds, and
// never the worms and flint it keeps.
export const salesOf = (
  goods: Unsold[],
  inventory: InventoryItem[],
  unsellable: string[],
): Sale[] => {
  const held = countsOf(inventory);

  return goods.flatMap(({ id, name, quantity: brought }): Sale[] => {
    const spare = (held.get(id) ?? 0) - (KEPT[id] ?? 0);
    const quantity = Math.min(brought, spare);

    if (quantity <= 0 || unsellable.includes(id)) {
      return [];
    }

    return [{ id, name, quantity }];
  });
};

// When the next sale of a round may go, counted from a message sent now.
export const nextSaleFrom = (now: Date): string =>
  new Date(now.getTime() + SALE_GAP_MS).toISOString();
