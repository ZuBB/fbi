import {
  EXPEDITIONS,
  type Expedition,
} from '../../../shared/protocol/expeditions.js';
import { CATALOG_GOODS } from '../../../shared/protocol/goods-catalog.js';
import {
  GoodsCategory,
  type Fact,
  type InventoryItem,
  type LevelGoods,
  type ProfileFact,
} from '../../world/world.types.js';

// By catalog id.
export type Needs = Readonly<Record<string, number>>;

// How many of a good the player holds, by catalog id.
export type Held = (id: string) => number;

export type Sale = { name: string; quantity: number };

// Goods the drill may sell to make room: what the mine and the meadow mint,
// and seeds. The player's own extended prestige goods are added by level.
const SELLABLE = new Set<GoodsCategory>([
  GoodsCategory.Mine,
  GoodsCategory.Meadow,
  GoodsCategory.Seed,
]);

const LIST_SEPARATOR = ', ';
// What the market calls each good, by catalog id: 'кристал джунглів'.
const SALE_NAMES = new Map(
  CATALOG_GOODS.map((good): [string, string] => [
    good.id,
    good.title.toLowerCase(),
  ]),
);
const LABELS = new Map(
  CATALOG_GOODS.map((good): [string, string] => [
    good.id,
    `${good.icon ?? ''}${good.title}`,
  ]),
);

// '💎Кристал Джунглів', or the id of a good the catalog does not list.
export const goodLabel = (id: string): string => LABELS.get(id) ?? id;

const owned = (items: readonly InventoryItem[], id: string): number =>
  items
    .filter((item): boolean => item.id === id)
    .reduce((sum, item): number => sum + item.quantity, 0);

// What the player holds: the `рівень` reply's counts, or the inventory's once
// it is newer. Goods only leave by a level-up, which brings a new reply, so
// the higher count wins: a long inventory lists only icons and can miss a 💎.
export const heldBy = (
  reply: Fact<LevelGoods>,
  inventory: Fact<InventoryItem[]> | null,
): Held => {
  const newer = inventory && inventory.observedAt > reply.observedAt;

  return (id: string): number => {
    const told = reply.value.have[id] ?? 0;

    return newer ? Math.max(told, owned(inventory.value, id)) : told;
  };
};

// What the level still lacks, by catalog id.
export const lacking = (needs: Needs, held: Held): Map<string, number> =>
  new Map(
    Object.entries(needs)
      .map(([id, need]): [string, number] => [id, need - held(id)])
      .filter(([, short]): boolean => short > 0),
  );

// '💎Кристал Джунглів 2/3, 💠Печерний діамант 0/2'
export const describeNeeds = (needs: Needs, held: Held): string =>
  Object.entries(needs)
    .map(([id, need]): string => `${goodLabel(id)} ${held(id)}/${need}`)
    .join(LIST_SEPARATOR);

export const isOpen = (expedition: Expedition, profile: ProfileFact): boolean =>
  profile.level >= expedition.level &&
  profile.extendedPrestigeLevel >= expedition.extendedPrestige;

// The first open expedition, in the order they open, that brings something
// the level lacks. Never the abyss: nobody has seen its loot.
export const pickExpedition = (
  profile: ProfileFact,
  missing: ReadonlyMap<string, number>,
): Expedition | null =>
  EXPEDITIONS.find(
    (expedition): boolean =>
      isOpen(expedition, profile) &&
      expedition.loot.some((id): boolean => missing.has(id)),
  ) ?? null;

// The biggest stack the drill may sell, as much of it as `room` asks for.
// Never artifacts, vegetables, rare finds or manor goods, nothing the level
// needs, and nothing the market refused before.
export const saleFor = (
  items: readonly InventoryItem[],
  room: number,
  options: {
    extendedPrestigeLevel: number;
    keep: Needs | null;
    refused: readonly string[];
  },
): Sale | null => {
  const { extendedPrestigeLevel, keep, refused } = options;
  const [biggest] = items
    .filter(
      (item): boolean =>
        ((item.category !== null && SELLABLE.has(item.category)) ||
          (extendedPrestigeLevel > 0 &&
            item.epLevel === extendedPrestigeLevel)) &&
        keep?.[item.id] === undefined &&
        !refused.includes(item.name.toLowerCase()),
    )
    .toSorted((left, right): number => right.quantity - left.quantity);

  return biggest
    ? { name: biggest.name, quantity: Math.min(biggest.quantity, room) }
    : null;
};

// A good of the latest harvest the level ahead does not need, as many as the
// harvest brought, so what earlier harvests left stays. Nothing while the
// level names goods the catalog does not know: one of them may be in the haul.
export const haulSaleFor = (
  loot: Needs,
  level: LevelGoods,
  skipped: readonly string[],
): Sale | null => {
  if (level.unread.length > 0) {
    return null;
  }

  for (const [id, quantity] of Object.entries(loot)) {
    const name = SALE_NAMES.get(id);

    if (
      name &&
      quantity > 0 &&
      level.need[id] === undefined &&
      !skipped.includes(name)
    ) {
      return { name, quantity };
    }
  }

  return null;
};

// Whether `name`, as sent to the market, is a good of this harvest.
export const isHaulGood = (loot: Needs, name: string): boolean =>
  Object.keys(loot).some((id): boolean => SALE_NAMES.get(id) === name);
