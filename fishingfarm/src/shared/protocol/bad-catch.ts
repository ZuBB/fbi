// A bad catch is a game line that opens with 🎣💀. Some mute the player on
// Twitch for the stated minutes; the rest only slow the rod.
export const MUTE_PENALTY = 'mute';
export const ROD_COOLDOWN_PENALTY = 'rod-cooldown';
export const UNKNOWN_PENALTY = 'unknown';
export const BAD_CATCH_PENALTIES = [
  MUTE_PENALTY,
  ROD_COOLDOWN_PENALTY,
  UNKNOWN_PENALTY,
] as const;
export type BadCatchPenalty = (typeof BAD_CATCH_PENALTIES)[number];

export const UNKNOWN_VARIANT = 'unknown';
export const BAD_CATCH_VARIANTS = [
  'spirit',
  'jellyfish',
  'chest',
  'water-hand',
  'urchin',
  'toxic-algae',
  'anchor',
  'mermaid',
  'phone',
  UNKNOWN_VARIANT,
] as const;
export type BadCatchVariant = (typeof BAD_CATCH_VARIANTS)[number];

export type MuteMeaningState = {
  penalty: 'mute';
  variant: BadCatchVariant;
  durationMinutes: number;
};

export type RodPenaltyMeaningState = {
  penalty: 'rod-cooldown';
  variant: BadCatchVariant;
  // Null when the line names no multiplier.
  cooldownMultiplier: number | null;
};

export type UnknownBadCatchMeaningState = {
  penalty: 'unknown';
  variant: BadCatchVariant;
};

export type BadCatchMeaningState =
  | MuteMeaningState
  | RodPenaltyMeaningState
  | UnknownBadCatchMeaningState;

// Words that tell the variants apart, as the game writes them.
const VARIANT_KEYWORDS: readonly (readonly [string, BadCatchVariant])[] = [
  ['склянку', 'spirit'],
  ['медузу', 'jellyfish'],
  ['скриню', 'chest'],
  ['рука водяника', 'water-hand'],
  ['їжака', 'urchin'],
  ['водорість', 'toxic-algae'],
  ['якір', 'anchor'],
  ['русалку', 'mermaid'],
  ['телефон', 'phone'],
];

export const toBadCatchVariant = (message: string): BadCatchVariant => {
  const lower = message.toLowerCase();
  return (
    VARIANT_KEYWORDS.find(([keyword]) => lower.includes(keyword))?.[1] ??
    UNKNOWN_VARIANT
  );
};
