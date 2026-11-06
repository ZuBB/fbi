import { MEAL_IDS, POTION_IDS } from './recipes.js';

const CONSUMABLE_VALUE = 'consumable:';
const ROD_VALUE = 'rod';
const EQUIPMENT_ROD_VALUE = 'equipment:rod';
const PRESTIGE_VALUE = 'prestige';
const PROFILE_PRESTIGE_VALUE = 'profile:prestige';
const REPLACE_VALUE = 'replace';
const TEMPORARY_VALUE = 'temporary';
const CALM_EVENT_NAME = 'Штиль';
// States stored before the cut was parsed have none; Штиль gave 30% then.
const DEFAULT_CALM_COOLDOWN_PERCENT = 30;

export const PLAYER_BUFFS_STATE = 'player-buffs' as const;
export const TWO_DAY_EVENT_STATE = 'two-day-event' as const;
export const PLAYER_PROFILE_STATE = 'player-profile' as const;
export const TWO_DAY_EVENT_BUFF_SOURCE = 'two-day-event' as const;
export const SOURCE_BUFFS_STATE_PREFIX = 'source-buffs:' as const;

export type BuffOperation = 'percent' | 'multiply';

export const playerBuffSource = (source: string): string => {
  if (source.startsWith(CONSUMABLE_VALUE)) {
    const recipe = source.slice('consumable:'.length);
    if (Object.values(MEAL_IDS).some((value): boolean => value === recipe))
      return `recipes:meal:${recipe}`;
    if (Object.values(POTION_IDS).some((value): boolean => value === recipe))
      return `recipes:potion:${recipe}`;
    return `recipes:unknown:${recipe}`;
  }
  if (source === ROD_VALUE) return EQUIPMENT_ROD_VALUE;
  if (source === PRESTIGE_VALUE) return PROFILE_PRESTIGE_VALUE;
  return source;
};

export type BuffEffectType =
  | 'chance-to-catch'
  | 'rareness'
  | 'cooldown'
  | 'protection'
  | 'xp'
  | 'money'
  | 'double-money-chance'
  | 'mining-yield'
  | 'gathering-yield';

export type ParsedBuffEffect = {
  source: string;
  sourceLabel: string;
  type: BuffEffectType;
  value: number;
  perStackValue: number;
  stackCount: number;
  validTill: string | null;
  rawSegment: string;
  usableForCooldown: boolean;
};

export type PlayerBuffsState = {
  observedAt: string;
  effects: ParsedBuffEffect[];
};

export type SourceBuffsState = {
  mode: 'replace' | 'temporary';
  source: string;
  observedAt: string;
  validTill: string | null;
  effects: ParsedBuffEffect[];
};
export const BOAT_STATE = 'boat' as const;

export const TWO_DAY_EVENT_NAMES = [
  'Шторм',
  'Повний місяць',
  'Фестиваль врожаю',
  'Золота лихоманка',
  'Рибальський турнір',
  'Штиль',
  'День травника',
  // No event is active; the game still reports it like one.
  'Спокійний день',
] as const;

export type TwoDayEventName = (typeof TWO_DAY_EVENT_NAMES)[number];

export type TwoDayEventState = {
  name: TwoDayEventName;
  observedAt: string;
  validTill: string;
  // The fishing cooldown cut the message states; it varies between runs.
  cooldownPercent?: number;
};

export const isPlayerBuffsState = (
  value: unknown,
): value is PlayerBuffsState => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PlayerBuffsState>;
  return (
    typeof candidate.observedAt === 'string' &&
    Array.isArray(candidate.effects) &&
    candidate.effects.every(
      // oxlint-disable-next-line complexity
      (effect): effect is ParsedBuffEffect => {
        if (!effect || typeof effect !== 'object') return false;
        const item = effect as Partial<ParsedBuffEffect>;
        return (
          typeof item.source === 'string' &&
          typeof item.sourceLabel === 'string' &&
          typeof item.type === 'string' &&
          typeof item.value === 'number' &&
          Number.isFinite(item.value) &&
          typeof item.perStackValue === 'number' &&
          Number.isFinite(item.perStackValue) &&
          typeof item.stackCount === 'number' &&
          Number.isInteger(item.stackCount) &&
          (item.validTill === null || typeof item.validTill === 'string') &&
          typeof item.rawSegment === 'string' &&
          typeof item.usableForCooldown === 'boolean'
        );
      },
    )
  );
};

export const isTwoDayEventState = (
  value: unknown,
): value is TwoDayEventState => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<TwoDayEventState>;
  return (
    typeof candidate.name === 'string' &&
    TWO_DAY_EVENT_NAMES.includes(candidate.name) &&
    typeof candidate.observedAt === 'string' &&
    typeof candidate.validTill === 'string' &&
    (candidate.cooldownPercent === undefined ||
      Number.isFinite(candidate.cooldownPercent))
  );
};

export const isSourceBuffsState = (
  value: unknown,
): value is SourceBuffsState => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<SourceBuffsState>;
  return (
    (candidate.mode === REPLACE_VALUE || candidate.mode === TEMPORARY_VALUE) &&
    typeof candidate.source === 'string' &&
    typeof candidate.observedAt === 'string' &&
    (candidate.validTill === null || typeof candidate.validTill === 'string') &&
    Array.isArray(candidate.effects)
  );
};

// The cooldown cut the event gives every player, or null when it gives none.
export const twoDayEventCooldownPercent = (
  event: TwoDayEventState,
): number | null =>
  event.name === CALM_EVENT_NAME
    ? (event.cooldownPercent ?? DEFAULT_CALM_COOLDOWN_PERCENT)
    : null;
