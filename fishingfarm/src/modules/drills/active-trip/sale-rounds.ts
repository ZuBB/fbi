import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import { GoodsCategory, type InventoryItem } from '../../world/world.types.js';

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

export type Round = { group: SaleGroup; closing: boolean };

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

// Which goods each group sells, by the catalog's kind of good: the regular
// group takes the trip's own kind, and extended prestige goods are the ones
// the player's own level mints.
const IN_GROUP: Record<
  SaleGroup,
  (item: InventoryItem, level: number, regular: GoodsCategory) => boolean
> = {
  [SaleGroup.Extended]: (item, level) => level > 0 && item.epLevel === level,
  [SaleGroup.Regular]: (item, _level, regular) => item.category === regular,
  [SaleGroup.Seeds]: (item) => item.category === GoodsCategory.Seed,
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

// The round to run now: the next closing round once the player is back from
// the trip, otherwise the group that has been due the longest.
export const dueRound = (
  dueAt: Record<SaleGroup, string> | null,
  closing: SaleGroup[] | null,
  away: boolean,
  now: Date,
): Round | null => {
  if (!away) {
    const [group] = closing ?? CLOSING_ORDER;

    return group ? { group, closing: true } : null;
  }

  const [first] = Object.values(SaleGroup)
    .map((group): [SaleGroup, number] => [
      group,
      Date.parse(dueAt?.[group] ?? ''),
    ])
    .filter(([, time]): boolean => time <= now.getTime())
    .toSorted(([, a], [, b]): number => a - b);

  return first ? { group: first[0], closing: false } : null;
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
  extendedPrestigeLevel: number,
  regular: GoodsCategory,
): Sale[] => {
  const goods = items.filter(
    (item): boolean =>
      IN_GROUP[group](item, extendedPrestigeLevel, regular) &&
      !unsellable.includes(item.id),
  );
  const names = new Map(
    goods.map((item): [string, string] => [item.id, item.name]),
  );

  return [...countsOf(goods)].flatMap(([id, owned]): Sale[] => {
    const quantity = owned - (baseline[id] ?? 0);

    return quantity > 0 ? [{ id, name: names.get(id) ?? id, quantity }] : [];
  });
};
