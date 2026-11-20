export enum ExpeditionId {
  Jungle = 'jungle',
  Caves = 'caves',
  Ruins = 'ruins',
  Volcano = 'volcano',
  Abyss = 'abyss',
}

export type Expedition = {
  id: ExpeditionId;
  // What the replies call it: 'експедиція до Руїни завершена!'.
  title: string;
  icon: string;
  // What a launch sends after the command: '!експедиція Руїни'. The game
  // recognises it only in the letter case its list shows.
  arg: string;
  // The level that opens it.
  level: number;
  // The extended prestige it needs; 0 for the rest.
  extendedPrestige: number;
  minutes: number;
  // Catalog ids of the goods it has been seen to bring back.
  loot: readonly string[];
};

// When a run of the Expeditioning drill is over.
export enum ExpeditioningGoal {
  // The next level's goods are in the inventory.
  NextLevel = 'next-level',
  // This many expeditions the run launched are collected.
  Count = 'count',
  // Never: until stopped by hand.
  Stopped = 'stopped',
}

export type ExpeditioningUntil =
  | { kind: ExpeditioningGoal.NextLevel }
  | { kind: ExpeditioningGoal.Count; count: number }
  | { kind: ExpeditioningGoal.Stopped };

// What a run of the Expeditioning drill is started with.
export type ExpeditioningOptions = {
  // Null: the drill picks the one that brings what the next level lacks.
  expedition: ExpeditionId | null;
  until: ExpeditioningUntil;
};

// Below this level the game lists no expeditions.
export const EXPEDITION_LEVEL = 10;
// A new expedition can start this long after the last one is collected, even
// when its loot was lost to a full inventory.
export const EXPEDITION_COOLDOWN_MINUTES = 30;

// oxlint-disable no-magic-numbers -- the tables state the game's values

// From the game's guide and the chat logs of June and July 2026. The abyss is
// in the guide only: its argument is a guess and its loot not yet seen.
export const EXPEDITIONS: readonly Expedition[] = [
  {
    id: ExpeditionId.Jungle,
    title: 'Джунглі',
    icon: '🌴',
    arg: 'Джунглі',
    level: 10,
    extendedPrestige: 0,
    minutes: 120,
    loot: [
      'jungle_crystal',
      'exotic_flower',
      'liana_rope',
      'parrot_feather',
      'ancient_seed',
    ],
  },
  {
    id: ExpeditionId.Caves,
    title: 'Печери',
    icon: '🦇',
    arg: 'Печери',
    level: 11,
    extendedPrestige: 0,
    minutes: 150,
    loot: [
      'cave_diamond',
      'stalactite',
      'glowing_mushroom',
      'bat_wing',
      'underground_water',
    ],
  },
  {
    id: ExpeditionId.Ruins,
    title: 'Руїни',
    icon: '🏛️',
    arg: 'Руїни',
    level: 12,
    extendedPrestige: 0,
    minutes: 180,
    loot: [
      'ruins_artifact',
      'ancient_coin',
      'mystic_scroll',
      'stone_tablet',
      'enchanted_dust',
    ],
  },
  {
    id: ExpeditionId.Volcano,
    title: 'Вулкан',
    icon: '🌋',
    arg: 'Вулкан',
    level: 13,
    extendedPrestige: 0,
    minutes: 210,
    loot: [
      'volcanic_core',
      'obsidian_shard',
      'fire_essence',
      'lava_stone',
      'phoenix_ash',
    ],
  },
  {
    id: ExpeditionId.Abyss,
    title: 'Безодня',
    icon: '🕳️',
    arg: 'Безодня',
    level: 14,
    extendedPrestige: 1,
    minutes: 240,
    loot: [],
  },
];

// The goods `!рівень` spends to reach each level, by catalog id. From the
// guide; levels 12 to 15 also match the game's "📊 рівень N потребує" replies.
// Levels after an extended prestige may differ.
export const LEVEL_GOODS: Readonly<
  Record<number, Readonly<Record<string, number>>>
> = {
  11: { jungle_crystal: 3 },
  12: { cave_diamond: 2, stalactite: 5 },
  13: { ruins_artifact: 2, ancient_coin: 8 },
  14: { volcanic_core: 2, obsidian_shard: 4 },
  15: {
    volcanic_core: 1,
    ruins_artifact: 1,
    cave_diamond: 1,
    jungle_crystal: 1,
  },
};
// oxlint-enable no-magic-numbers

const BY_ID = new Map(
  EXPEDITIONS.map((expedition): [ExpeditionId, Expedition] => [
    expedition.id,
    expedition,
  ]),
);

export const expeditionById = (id: ExpeditionId): Expedition | null =>
  BY_ID.get(id) ?? null;

// The expedition a reply names, by its title.
export const expeditionByTitle = (title: string): Expedition | null =>
  EXPEDITIONS.find(
    (expedition): boolean =>
      expedition.title.toLowerCase() === title.trim().toLowerCase(),
  ) ?? null;
