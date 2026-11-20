// The four sea bosses that show up on their own, as opposed to the guild
// raid's 🗿 Морський Голем, which a guild summons.

export type SeaBossKind = {
  marker: string;
  name: string;
  // For file names.
  slug: string;
};

export type SeaBossAttacker = { login: string; damage: number };

// 'Кракен АТАКУЄ! HP: 25000 | У вас 15 хвилин! Пишіть !атака ⚔️'
export type SeaBossAppearedState = {
  name: string;
  hp: number | null;
  minutes: number | null;
};

// 'атакує 🐙 на 370 шкоди! HP: 3130/3500 (89%)'
export type SeaBossHitState = {
  marker: string | null;
  damage: number;
  hpLeft: number;
  hpMax: number;
  percentLeft: number | null;
};

// 'Кракен ПЕРЕМОЖЕНИЙ! 🎉 Учасники (5) отримали по 12000💰! Топ: @a: 7818шк | @b: 4410шк'
export type SeaBossDefeatedState = {
  name: string;
  participants: number | null;
  rewardEach: number | null;
  top: SeaBossAttacker[];
};

// 'Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀'
export type SeaBossFledState = {
  name: string;
  damagePercent: number | null;
  rewardedFighters: number | null;
  minHits: number | null;
  penalizedIdlers: number | null;
  idlerPenalty: number | null;
};

export const SEA_BOSS_KINDS: readonly SeaBossKind[] = [
  { marker: '🐉', name: 'Морський Змій', slug: 'sea-serpent' },
  { marker: '🦑', name: 'Кракен', slug: 'kraken' },
  { marker: '🐙', name: 'Гігантський Восьминіг', slug: 'giant-octopus' },
  { marker: '🦈', name: 'Акула-Мегалодон', slug: 'megalodon' },
];

// Active until a beaten or fled broadcast ends it; unknown when the next boss
// came before any end was seen.
export const ACTIVE_OUTCOME = 'active';
export const DEFEATED_OUTCOME = 'defeated';
export const FLED_OUTCOME = 'fled';
export const UNKNOWN_OUTCOME = 'unknown';
export const SEA_BOSS_OUTCOMES = [
  ACTIVE_OUTCOME,
  DEFEATED_OUTCOME,
  FLED_OUTCOME,
  UNKNOWN_OUTCOME,
] as const;
export type SeaBossOutcome = (typeof SEA_BOSS_OUTCOMES)[number];

export const REQUESTED_SCREENSHOT = 'requested';
export const CAPTURED_SCREENSHOT = 'captured';
export const FAILED_SCREENSHOT = 'failed';
export const NO_OVERLAY_SCREENSHOT = 'no-overlay';
export const EXPIRED_SCREENSHOT = 'expired';
export const SEA_BOSS_SCREENSHOT_STATUSES = [
  REQUESTED_SCREENSHOT,
  CAPTURED_SCREENSHOT,
  FAILED_SCREENSHOT,
  NO_OVERLAY_SCREENSHOT,
  EXPIRED_SCREENSHOT,
] as const;
export type SeaBossScreenshotStatus =
  (typeof SEA_BOSS_SCREENSHOT_STATUSES)[number];

export const findSeaBossKindByName = (name: string): SeaBossKind | null =>
  SEA_BOSS_KINDS.find((kind) => kind.name === name) ?? null;

export const findSeaBossKindByMarker = (marker: string): SeaBossKind | null =>
  SEA_BOSS_KINDS.find((kind) => kind.marker === marker) ?? null;
