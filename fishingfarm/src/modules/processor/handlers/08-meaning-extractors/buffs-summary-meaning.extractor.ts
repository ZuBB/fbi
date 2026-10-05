import {
  MILLISECONDS_PER_MINUTE,
  MINUTES_PER_HOUR,
} from '../../../../shared/constants/time.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  PLAYER_BUFFS_STATE,
  type BuffEffectType,
  type ParsedBuffEffect,
} from '../../../../shared/protocol/current-buffs.js';
import { RECIPE_NAMES, recipeId } from '../../../../shared/protocol/recipes.js';

const SPEED_POTION_VALUE_PER_STACK = 15;
const VEGETABLE_SALAD_VALUE_PER_STACK = 12;

const PRESTIGE_VALUE = 'prestige';
const EXTENDED_PRESTIGE_VALUE = 'profile:extended-prestige';
const FIELD_SEPARATOR = '|';
const DOUBLE_MONEY_CHANCE_VALUE = 'double-money-chance';
const COOLDOWN_VALUE = 'cooldown';

const TYPE_BY_TOKEN: Record<string, BuffEffectType> = {
  улов: 'chance-to-catch',
  рідк: 'rareness',
  рідкісність: 'rareness',
  кд: 'cooldown',
  кулдаун: 'cooldown',
  захист: 'protection',
  xp: 'xp',
  хутро: 'money',
  шахта: 'mining-yield',
  гал: 'gathering-yield',
};

const SOURCE_BY_ICON: Record<string, string> = {
  '🎣': 'rod',
  '🎩': 'equipment:hat',
  '🥾': 'equipment:boots',
  '👖': 'equipment:pants',
  '🪑': 'equipment:chair',
  '🧤': 'equipment:gloves',
  '🗡️': 'equipment:harpoon',
  '🪶': 'equipment:amulet',
  '💍': 'equipment:ring',
  '⛵': 'boat',
  '🏠': 'house',
  '★': 'prestige',
  '⛏️': 'tool:mine',
  '🌿': 'tool:gathering',
  '🧪': 'consumable',
  '🥗': 'consumable',
  '🗺️': 'location',
  '🦦': 'pet:otter',
  '🐱': 'pet:cat',
  '🐸': 'pet:frog',
  '🦆': 'pet:duck',
};

const sourceFor = (segment: string): string => {
  for (const name of RECIPE_NAMES) {
    if (segment.includes(name)) return `consumable:${recipeId(name)}`;
  }

  if (/^★+/u.test(segment)) return PRESTIGE_VALUE;
  if (/^✦ЕП\d*/u.test(segment)) return EXTENDED_PRESTIGE_VALUE;

  const icon = Object.keys(SOURCE_BY_ICON).find((candidate): boolean =>
    segment.startsWith(candidate),
  );

  const label = segment
    .split(/(?=[+-]?\d+%)/u)[0]
    .trim()
    .replace(/\s+x\d+$/iu, '');
  return icon ? SOURCE_BY_ICON[icon] : `unknown:${label || segment}`;
};

const parseDuration = (segment: string, observedAt: string): string | null => {
  const match = segment.match(/\((?:(\d+)г)?\s*(?:(\d+)хв)?\)/u);
  if (!match) return null;
  const durationMs =
    (Number(match[1] ?? 0) * MINUTES_PER_HOUR + Number(match[2] ?? 0)) *
    MILLISECONDS_PER_MINUTE;
  return durationMs > 0
    ? new Date(Date.parse(observedAt) + durationMs).toISOString()
    : null;
};

// oxlint-disable-next-line complexity
export const extractBuffsSummaryMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const body = message.replace(/^[:\s]*бафи:\s*/iu, '');
  if (body === message) return null;

  const effects: ParsedBuffEffect[] = [];
  for (const raw of body.split(FIELD_SEPARATOR)) {
    const segment = raw.trim();
    if (!segment) continue;
    const source = sourceFor(segment);
    const stackCount = Number(segment.match(/\bx(\d+)\b/iu)?.[1] ?? 1);
    const validTill = parseDuration(segment, observedAt);

    const doubleMoney = segment.match(/(\d+)%x2хутро/iu);
    if (doubleMoney) {
      effects.push({
        source,
        sourceLabel: segment.split(/(?=[+-]?\d+%)/u)[0].trim(),
        type: DOUBLE_MONEY_CHANCE_VALUE,
        value: Number(doubleMoney[1]),
        perStackValue: Number(doubleMoney[1]),
        stackCount: 1,
        validTill,
        rawSegment: segment,
        usableForCooldown: false,
      });
    }

    const regex =
      /[+-]?(\d+)%\s*(рідкісність|кулдаун|улов|рідк|кд|захист|XP|хутро|швидк|шахта|гал)/giu;
    for (const match of segment.matchAll(regex)) {
      if (doubleMoney && match.index === doubleMoney.index) continue;
      const value = Number(match[1]);
      const token = match[2].toLowerCase();
      const types: BuffEffectType[] =
        token === 'швидк' && source === 'equipment:amulet'
          ? ['gathering-yield', 'mining-yield']
          : TYPE_BY_TOKEN[token]
            ? [TYPE_BY_TOKEN[token]]
            : [];
      if (types.length === 0) continue;
      const knownPerStack =
        source === 'consumable:speed-potion'
          ? SPEED_POTION_VALUE_PER_STACK
          : source === 'consumable:vegetable-salad'
            ? VEGETABLE_SALAD_VALUE_PER_STACK
            : value / stackCount;
      const consistent =
        Number.isInteger(knownPerStack) && knownPerStack * stackCount === value;
      for (const type of types)
        effects.push({
          source,
          sourceLabel: segment.split(/(?=[+-]?\d+%)/u)[0].trim(),
          type,
          value,
          perStackValue: knownPerStack,
          stackCount,
          validTill,
          rawSegment: segment,
          usableForCooldown:
            type !== COOLDOWN_VALUE || stackCount === 1 || consistent,
        });
    }
  }

  return effects.length > 0
    ? { objectType: PLAYER_BUFFS_STATE, state: { observedAt, effects } }
    : null;
};
