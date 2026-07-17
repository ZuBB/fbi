import type { BuffEffectType, ParsedBuffEffect } from '../../../../shared/protocol/current-buffs.js';

const TYPE_BY_TOKEN: Record<string, BuffEffectType> = {
  'рідк': 'rareness',
  'рідкість': 'rareness',
  'кд': 'cooldown',
  'кулдаун': 'cooldown',
  'хутро': 'money',
  'xp': 'xp',
  'улов': 'catch',
  'захист': 'protection',
};

export const parseBuffEffects = (
  text: string,
  source: string,
  validTill: string | null,
): ParsedBuffEffect[] => [...text.matchAll(
  /[+-]?(\d+)%\s*(рідкість|кулдаун|рідк|кд|хутро|XP|улов|захист)/giu,
)].flatMap((match) => {
  const type = TYPE_BY_TOKEN[match[2].toLowerCase()];
  if (!type) return [];
  const value = Number(match[1]);
  return [{
    source,
    sourceLabel: source,
    type,
    value,
    perStackValue: value,
    stackCount: 1,
    validTill,
    rawSegment: text,
    usableForCooldown: true,
  } satisfies ParsedBuffEffect];
});
