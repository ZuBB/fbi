import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import type { InventoryItem } from '../../world/world.types.js';

export enum SaleGroup {
  Extended = 'extended',
  Regular = 'regular',
  Seeds = 'seeds',
}

export type Sale = {
  id: string;
  name: string;
  quantity: number;
};

const EXTENDED_ROUND_MINUTES = 11;
const REGULAR_ROUND_MINUTES = 16;
const SEEDS_ROUND_MINUTES = 31;

// Every group is sold on its own clock, counted from the start of the trip.
const ROUND_MINUTES: Record<SaleGroup, number> = {
  [SaleGroup.Extended]: EXTENDED_ROUND_MINUTES,
  [SaleGroup.Regular]: REGULAR_ROUND_MINUTES,
  [SaleGroup.Seeds]: SEEDS_ROUND_MINUTES,
};

// Once the player is back, every group gets one more round, in this order.
export const CLOSING_ORDER: readonly SaleGroup[] = [
  SaleGroup.Regular,
  SaleGroup.Seeds,
  SaleGroup.Extended,
];

// Each extended prestige level mints its own goods in the mine and the meadow,
// replacing the previous level's. A player only ever mints one level's goods,
// so selling every level's goods works without knowing the player's level.
const EXTENDED_PRESTIGE_GOODS: Record<number, readonly string[]> = {
  1: ['coral_berry', 'palm_oil', 'tropical_salt', 'exotic_moss'],
};

// TODO: the meadow's goods (chamomile, mushroom, berries, wormwood, lavender,
// lotus) join Regular once the drill gathers too.
const MINE_GOODS: readonly string[] = ['flint', 'worm'];

const SEEDS: readonly string[] = [
  'onion_seed',
  'garlic_seed',
  'carrot_seed',
  'tomato_seed',
  'potato_seed',
  'pepper_seed',
  'pumpkin_seed',
];

// Goods outside every group are never sold.
const GOODS: Record<SaleGroup, ReadonlySet<string>> = {
  [SaleGroup.Extended]: new Set(Object.values(EXTENDED_PRESTIGE_GOODS).flat()),
  [SaleGroup.Regular]: new Set(MINE_GOODS),
  [SaleGroup.Seeds]: new Set(SEEDS),
};

export const countsOf = (items: InventoryItem[]): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const item of items) {
    counts.set(item.id, (counts.get(item.id) ?? 0) + item.quantity);
  }

  return counts;
};

// The first point of this group's clock that is still ahead; a late round
// does not make the next ones bunch up.
export const nextDueAt = (
  startedAt: number,
  group: SaleGroup,
  now: Date,
): Date => {
  const intervalMs = ROUND_MINUTES[group] * MILLISECONDS_PER_MINUTE;
  const passed = Math.max(0, now.getTime() - startedAt);
  const rounds = Math.floor(passed / intervalMs) + 1;

  return new Date(startedAt + rounds * intervalMs);
};

export const firstDueAt = (startedAt: string): Record<SaleGroup, string> => {
  const start = Date.parse(startedAt);
  const dueAt = (group: SaleGroup): string =>
    nextDueAt(start, group, new Date(start)).toISOString();

  return {
    [SaleGroup.Extended]: dueAt(SaleGroup.Extended),
    [SaleGroup.Regular]: dueAt(SaleGroup.Regular),
    [SaleGroup.Seeds]: dueAt(SaleGroup.Seeds),
  };
};

// Lowers the baseline to whatever the inventory holds less of now.
export const lowered = (
  baseline: Record<string, number>,
  counts: Map<string, number>,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(baseline).map(([id, quantity]): [string, number] => [
      id,
      Math.min(quantity, counts.get(id) ?? 0),
    ]),
  );

// Everything of the group the inventory holds beyond the baseline.
export const salesOf = (
  group: SaleGroup,
  items: InventoryItem[],
  baseline: Record<string, number>,
  unsellable: string[],
): Sale[] => {
  const names = new Map(
    items.map((item): [string, string] => [item.id, item.name]),
  );

  return [...countsOf(items)].flatMap(([id, owned]): Sale[] => {
    const quantity = owned - (baseline[id] ?? 0);

    if (quantity <= 0 || !GOODS[group].has(id) || unsellable.includes(id)) {
      return [];
    }

    return [{ id, name: names.get(id) ?? id, quantity }];
  });
};
