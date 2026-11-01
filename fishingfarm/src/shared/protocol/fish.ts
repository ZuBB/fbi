export const FISH_RARITIES = ['regular', 'rare', 'epic', 'legendary'] as const;
export type FishRarity = (typeof FISH_RARITIES)[number];

// What the game shows for a fish: `🐟 Сом` in a catch, `🐟Сом` in the aquarium.
export type FishKind = {
  emoji: string | null;
  name: string;
};

export const STANDARD_GROUP = 'standard';
export const LANTERNS_GROUP = 'lanterns';
// Extended prestige sections are `ep1`, `ep2`, …
export const EXTENDED_PRESTIGE_GROUP_PREFIX = 'ep';

// The aquarium section as stored: `standard`, `ep<level>`, `lanterns`, or the
// label as printed when the section is new to us.
export type AquariumFish = FishKind & { group: string | null };

export type CaughtFishMeaningState = Record<string, unknown> & {
  fishEmoji: string | null;
  fishName: string;
  fur: number | null;
  xp: number | null;
};

export type NewSpeciesMeaningState = Record<string, unknown> & {
  fishEmoji: string | null;
  fishName: string;
  caughtKinds: number | null;
  totalKinds: number | null;
};

export type AchievementsListMeaningState = Record<string, unknown> & {
  // The fishing tier as printed, e.g. `🎣Титан(15k🐟)`.
  fishTier: string | null;
  // The tier's threshold: the player caught at least this many fish.
  fishTotal: number | null;
};

export type AquariumPartMeaningState = Record<string, unknown> & {
  part: number;
  parts: number;
  fish: AquariumFish[];
};

// A short collection is listed in the summary itself, with no parts.
export type AquariumMeaningState = Record<string, unknown> & {
  fish: AquariumFish[];
};
