// What kind of good a catalog row is, as `goods_catalog.category` stores it.
export enum GoodsCategory {
  // Minted in the mine: flint and worms.
  Mine = 'mine',
  // Minted in the meadow: herbs, mushrooms and berries.
  Meadow = 'meadow',
  // Minted in both the mine and the meadow; planted in the garden.
  Seed = 'seed',
  // Grown in the garden.
  Vegetable = 'vegetable',
  // Minted by an extended prestige level; `goods_catalog.ep_level` says which.
  ExtendedPrestige = 'extended-prestige',
  // Rare finds, such as the titan shard.
  ExtraRare = 'extra-rare',
  // Manor resources: kept in the house, never in the inventory.
  Manor = 'manor',
  // Found on expeditions only; levels 11 to 15 and the extended prestige
  // spend them. A temporary home until the game's own model is settled.
  Artifact = 'artifact',
  // Goods that fit no other kind yet.
  Other = 'other',
}

export type CatalogGood = {
  // The catalog's internal name.
  id: string;
  // What the game calls the good.
  title: string;
  icon: string | null;
  category: GoodsCategory;
};

// The regular goods. `db:migrate` writes them into `goods_catalog` by ID on
// every run (see `syncCatalogGoods`), so a title, icon or category changes
// here. Extended prestige goods are dynamic and stay out, and so do the other
// goods in `goods_catalog_candidates`.
export const CATALOG_GOODS: readonly CatalogGood[] = [
  { id: 'flint', title: 'Кремінь', icon: '🔥', category: GoodsCategory.Mine },
  { id: 'worm', title: "Черв'як", icon: '🪱', category: GoodsCategory.Mine },
  { id: 'berries', title: 'Ягоди', icon: '🫐', category: GoodsCategory.Meadow },
  {
    id: 'chamomile',
    title: 'Ромашка',
    icon: '🌼',
    category: GoodsCategory.Meadow,
  },
  {
    id: 'lavender',
    title: 'Лаванда',
    icon: '🪻',
    category: GoodsCategory.Meadow,
  },
  { id: 'lotus', title: 'Лотос', icon: '🪷', category: GoodsCategory.Meadow },
  { id: 'mushroom', title: 'Гриб', icon: '🍄', category: GoodsCategory.Meadow },
  {
    id: 'wormwood',
    title: 'Полин',
    icon: '🌾',
    category: GoodsCategory.Meadow,
  },
  {
    id: 'carrot_seed',
    title: 'Насіння моркви',
    icon: '🌱',
    category: GoodsCategory.Seed,
  },
  {
    id: 'garlic_seed',
    title: 'Насіння часнику',
    icon: '🥜',
    category: GoodsCategory.Seed,
  },
  {
    id: 'onion_seed',
    title: 'Насіння цибулі',
    icon: '🫛',
    category: GoodsCategory.Seed,
  },
  {
    id: 'pepper_seed',
    title: 'Насіння перцю',
    icon: '🫑',
    category: GoodsCategory.Seed,
  },
  {
    id: 'potato_seed',
    title: 'Насіння картоплі',
    icon: '🫘',
    category: GoodsCategory.Seed,
  },
  {
    id: 'pumpkin_seed',
    title: 'Насіння гарбуза',
    icon: '🥒',
    category: GoodsCategory.Seed,
  },
  {
    id: 'tomato_seed',
    title: 'Насіння помідора',
    icon: '🍒',
    category: GoodsCategory.Seed,
  },
  {
    id: 'carrot',
    title: 'Морква',
    icon: '🥕',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'garlic',
    title: 'Часник',
    icon: '🧄',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'onion',
    title: 'Цибуля',
    icon: '🧅',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'pepper',
    title: 'Перець',
    icon: '🌶️',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'potato',
    title: 'Картопля',
    icon: '🥔',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'pumpkin',
    title: 'Гарбуз',
    icon: '🎃',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'tomato',
    title: 'Помідор',
    icon: '🍅',
    category: GoodsCategory.Vegetable,
  },
  {
    id: 'sea_salt',
    title: 'Морська сіль',
    icon: '🧂',
    category: GoodsCategory.Other,
  },
  {
    id: 'titan_shard',
    title: 'Осколок Титана',
    icon: '💎',
    category: GoodsCategory.ExtraRare,
  },
  { id: 'stone', title: 'камінь', icon: '🪨', category: GoodsCategory.Manor },
  {
    id: 'manor_flint',
    title: 'кремінь',
    icon: null,
    category: GoodsCategory.Manor,
  },
  { id: 'wood', title: 'дерево', icon: '🪵', category: GoodsCategory.Manor },
  { id: 'pearl', title: 'перлина', icon: '🫧', category: GoodsCategory.Manor },
  { id: 'ring', title: 'перстень', icon: '💍', category: GoodsCategory.Manor },
  { id: 'amber', title: 'бурштин', icon: '💎', category: GoodsCategory.Manor },
  {
    id: 'four_leaf_clover',
    title: 'чотирилисник',
    icon: '🍀',
    category: GoodsCategory.Manor,
  },
  // Expedition finds, as `експедиція забрати` and `інв` name them. The game
  // sometimes shows another icon (🍄 for the glowing mushroom, 🔥 for the
  // volcanic core); the name still matches.
  // Jungle.
  {
    id: 'jungle_crystal',
    title: 'Кристал Джунглів',
    icon: '💎',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'exotic_flower',
    title: 'Екзотична квітка',
    icon: '🌺',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'liana_rope',
    title: 'Ліанова мотузка',
    icon: '🪢',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'parrot_feather',
    title: 'Перо папуги',
    icon: '🪶',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'ancient_seed',
    title: 'Стародавнє насіння',
    icon: '🌰',
    category: GoodsCategory.Artifact,
  },
  // Caves.
  {
    id: 'cave_diamond',
    title: 'Печерний діамант',
    icon: '💠',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'stalactite',
    title: 'Сталактит',
    icon: '🪨',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'glowing_mushroom',
    title: 'Світний гриб',
    icon: '💫',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'bat_wing',
    title: 'Крило кажана',
    icon: '🦇',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'underground_water',
    title: 'Підземна вода',
    icon: '💧',
    category: GoodsCategory.Artifact,
  },
  // Ruins.
  {
    id: 'ruins_artifact',
    title: 'Артефакт руїн',
    icon: '🏺',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'ancient_coin',
    title: 'Стародавня монета',
    icon: '🪙',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'mystic_scroll',
    title: 'Містичний сувій',
    icon: '📜',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'stone_tablet',
    title: "Кам'яна табличка",
    icon: '🗿',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'enchanted_dust',
    title: 'Зачарований пил',
    icon: '✨',
    category: GoodsCategory.Artifact,
  },
  // Volcano.
  {
    id: 'volcanic_core',
    title: 'Вулканічне ядро',
    icon: '💥',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'obsidian_shard',
    title: 'Осколок обсидіану',
    icon: '🖤',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'fire_essence',
    title: 'Есенція вогню',
    icon: '🔶',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'lava_stone',
    title: 'Лавовий камінь',
    icon: '🧱',
    category: GoodsCategory.Artifact,
  },
  {
    id: 'phoenix_ash',
    title: 'Попіл фенікса',
    icon: '🥀',
    category: GoodsCategory.Artifact,
  },
];

const CATEGORIES = new Set<string>(Object.values(GoodsCategory));

// A stored category, or null when it is missing or unknown.
export const toGoodsCategory = (value: string | null): GoodsCategory | null =>
  value !== null && CATEGORIES.has(value) ? (value as GoodsCategory) : null;
