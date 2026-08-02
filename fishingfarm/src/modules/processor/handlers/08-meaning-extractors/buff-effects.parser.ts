import type {
  BuffEffectType,
  ParsedBuffEffect,
} from '../../../../shared/protocol/current-buffs.js';

const TYPE_BY_TOKEN: Record<string, BuffEffectType> = {
  рідк: 'rareness',
  рідкість: 'rareness',
  кд: 'cooldown',
  кулдаун: 'cooldown',
  хутро: 'money',
  xp: 'xp',
  улов: 'chance-to-catch',
  захист: 'protection',
};

export const parseBuffEffects = (
  text: string,
  source: string,
  validTill: string | null,
): ParsedBuffEffect[] =>
  [
    ...text.matchAll(
      /[+-]?(\d+)%\s*(рідкість|кулдаун|рідк|кд|хутро|XP|улов|захист|швидк)/giu,
    ),
  ].flatMap((match) => {
    const token = match[2].toLowerCase();
    const types: BuffEffectType[] =
      token === 'швидк' && source === 'equipment:amulet'
        ? ['gathering-yield', 'mining-yield']
        : TYPE_BY_TOKEN[token]
          ? [TYPE_BY_TOKEN[token]]
          : [];
    if (types.length === 0) return [];
    const value = Number(match[1]);
    return types.map(
      (type): ParsedBuffEffect => ({
        source,
        sourceLabel: source,
        type,
        value,
        perStackValue: value,
        stackCount: 1,
        validTill,
        rawSegment: text,
        usableForCooldown: true,
      }),
    );
  });
