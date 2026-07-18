import {
  PLAYER_BUFFS_STATE,
  type BuffEffectType,
  type ParsedBuffEffect,
} from '../../../../shared/protocol/current-buffs.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

const TYPE_BY_TOKEN: Record<string, BuffEffectType> = {
  'улов': 'chance-to-catch',
  'рідк': 'rareness',
  'рідкісність': 'rareness',
  'кд': 'cooldown',
  'кулдаун': 'cooldown',
  'захист': 'protection',
  'xp': 'xp',
  'хутро': 'money',
  'шахта': 'mining-yield',
  'гал': 'gathering-yield',
};

const SOURCE_BY_ICON: Record<string, string> = {
  '🎣': 'rod', '🎩': 'equipment:hat', '🥾': 'equipment:boots', '👖': 'equipment:pants',
  '🪑': 'equipment:chair', '🧤': 'equipment:gloves', '🗡️': 'equipment:harpoon', '🪶': 'equipment:amulet',
  '💍': 'equipment:ring', '⛵': 'boat', '🏠': 'house', '★': 'prestige',
  '⛏️': 'tool:mine', '🌿': 'tool:gathering', '🧪': 'consumable', '🥗': 'consumable', '🗺️': 'location',
};

const sourceFor = (segment: string, index: number): string => {
  if (segment.includes('Зілля швидкості')) return 'consumable:speed-potion';
  if (segment.includes('Овочевий салат')) return 'consumable:vegetable-salad';
  if (segment.includes('Рідкісний еліксир')) return 'consumable:rare-elixir';
  if (/^★+/u.test(segment)) return 'prestige';
  const icon = Object.keys(SOURCE_BY_ICON).find((candidate): boolean => segment.startsWith(candidate));
  return icon ? SOURCE_BY_ICON[icon] : `unknown:${index}`;
};

const parseDuration = (segment: string, observedAt: string): string | null => {
  const match = segment.match(/\((?:(\d+)г)?\s*(?:(\d+)хв)?\)/u);
  if (!match) return null;
  const durationMs = (Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)) * 60_000;
  return durationMs > 0 ? new Date(Date.parse(observedAt) + durationMs).toISOString() : null;
};

// oxlint-disable-next-line complexity
export const extractBuffsSummaryMeaning = (
  message: string,
  observedAt: string,
): StateMeaning | null => {
  const body = message.replace(/^[:\s]*бафи:\s*/iu, '');
  if (body === message) return null;

  const effects: ParsedBuffEffect[] = [];
  for (const [index, raw] of body.split('|').entries()) {
    const segment = raw.trim();
    if (!segment) continue;
    const source = sourceFor(segment, index);
    const stackCount = Number(segment.match(/\bx(\d+)\b/iu)?.[1] ?? 1);
    const validTill = parseDuration(segment, observedAt);

    const doubleMoney = segment.match(/(\d+)%x2хутро/iu);
    if (doubleMoney) {
      effects.push({
        source, sourceLabel: segment.split(/(?=[+-]?\d+%)/u)[0].trim(),
        type: 'double-money-chance', value: Number(doubleMoney[1]),
        perStackValue: Number(doubleMoney[1]), stackCount: 1, validTill,
        rawSegment: segment, usableForCooldown: false,
      });
    }

    const regex = /[+-]?(\d+)%\s*(рідкісність|кулдаун|улов|рідк|кд|захист|XP|хутро|швидк|шахта|гал)/giu;
    for (const match of segment.matchAll(regex)) {
      if (doubleMoney && match.index === doubleMoney.index) continue;
      const value = Number(match[1]);
      const token = match[2].toLowerCase();
      const types: BuffEffectType[] = token === 'швидк' && source === 'equipment:amulet'
        ? ['gathering-yield', 'mining-yield']
        : TYPE_BY_TOKEN[token] ? [TYPE_BY_TOKEN[token]] : [];
      if (types.length === 0) continue;
      const knownPerStack = source === 'consumable:speed-potion' ? 15
        : source === 'consumable:vegetable-salad' ? 12 : value / stackCount;
      const consistent = Number.isInteger(knownPerStack) && knownPerStack * stackCount === value;
      for (const type of types) effects.push({
          source, sourceLabel: segment.split(/(?=[+-]?\d+%)/u)[0].trim(), type, value,
          perStackValue: knownPerStack, stackCount, validTill, rawSegment: segment,
          usableForCooldown: type !== 'cooldown' || stackCount === 1 || consistent,
        });
    }
  }

  return effects.length > 0
    ? { objectType: PLAYER_BUFFS_STATE, state: { observedAt, effects } }
    : null;
};
