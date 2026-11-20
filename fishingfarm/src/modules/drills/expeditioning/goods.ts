import {
  EXPEDITIONS,
  LEVEL_GOODS,
  type Expedition,
} from '../../../shared/protocol/expeditions.js';
import { CATALOG_GOODS } from '../../../shared/protocol/goods-catalog.js';
import {
  GoodsCategory,
  type InventoryItem,
  type PlayerWorld,
  type ProfileFact,
} from '../../world/world.types.js';

// By catalog id.
export type Needs = Readonly<Record<string, number>>;

export type Sale = { name: string; quantity: number };

// Goods the drill may sell to make room: what the mine and the meadow mint,
// and seeds. The player's own extended prestige goods are added by level.
const SELLABLE = new Set<GoodsCategory>([
  GoodsCategory.Mine,
  GoodsCategory.Meadow,
  GoodsCategory.Seed,
]);

const LIST_SEPARATOR = ', ';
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

// What the next level needs: what `!рівень` said about that level, else the
// guide's table, which holds only before an extended prestige. Null when
// neither knows: past level 15, or after an extended prestige.
export const nextLevelNeeds = (world: PlayerWorld): Needs | null => {
  const profile = world.profile?.value;

  if (!profile) {
    return null;
  }

  const next = profile.level + 1;
  const told = world.levelGoods?.value;

  if (told?.level === next) {
    return told.need;
  }

  return profile.extendedPrestigeLevel === 0
    ? (LEVEL_GOODS[next] ?? null)
    : null;
};

// What the next level still lacks after the inventory, by catalog id.
export const lacking = (
  needs: Needs,
  items: readonly InventoryItem[],
): Map<string, number> =>
  new Map(
    Object.entries(needs)
      .map(([id, need]): [string, number] => [id, need - owned(items, id)])
      .filter(([, short]): boolean => short > 0),
  );

// '💎Кристал Джунглів ×1, 💠Печерний діамант ×2'
export const describeLacking = (missing: ReadonlyMap<string, number>): string =>
  [...missing]
    .map(([id, short]): string => `${goodLabel(id)} ×${short}`)
    .join(LIST_SEPARATOR);

export const isOpen = (expedition: Expedition, profile: ProfileFact): boolean =>
  profile.level >= expedition.level &&
  profile.extendedPrestigeLevel >= expedition.extendedPrestige;

// The first open expedition, in the order they open, that brings something the
// next level lacks; else the highest open one. Never one whose loot nobody has
// seen: the abyss's argument is a guess, so it runs only when named.
export const pickExpedition = (
  profile: ProfileFact,
  missing: ReadonlyMap<string, number>,
): Expedition | null => {
  const open = EXPEDITIONS.filter(
    (expedition): boolean =>
      isOpen(expedition, profile) && expedition.loot.length > 0,
  );

  return (
    open.find((expedition): boolean =>
      expedition.loot.some((id): boolean => missing.has(id)),
    ) ??
    open.at(-1) ??
    null
  );
};

// The biggest stack the drill may sell, as much of it as `room` asks for.
// Never artifacts, vegetables, rare finds or manor goods, nothing the next
// level needs, and nothing the market refused before.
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
