import { describe, expect, test } from 'bun:test';

import type { PlayerBuffsState } from '../../../../../shared/protocol/current-buffs.js';
import { extractBuffsSummaryMeaning } from '../buffs-summary-meaning.extractor.js';

describe('buffs summary meaning', () => {
  test('parses effective multi-source and stacked buffs', () => {
    const message =
      'бафи: 🎣+30%улов +13%рідк | 🥾-26%кд | 🪶+12%швидк | 💍+13%рідк,+17%хутро,-8%кд | ⛵+34%хутро,-30%кд,+4%рідк | ★★★+12%хутро,+12%XP,+2%рідк,-4%кд | 🧪Зілля швидкості x3 -45%кд (3г01хв) | 🧪Рідкісний еліксир x2 +40%рідк (4г36хв)';
    const meaning = extractBuffsSummaryMeaning(
      message,
      '2026-07-17T10:00:00.000Z',
    );
    const state = meaning?.state as PlayerBuffsState;

    expect(
      state.effects.find(
        (effect) =>
          effect.source === 'equipment:boots' && effect.type === 'cooldown',
      )?.value,
    ).toBe(26);
    expect(
      state.effects.find(
        (effect) =>
          effect.source === 'equipment:ring' && effect.type === 'cooldown',
      )?.value,
    ).toBe(8);
    expect(state.effects.find((effect) => effect.source === 'rod')?.type).toBe(
      'chance-to-catch',
    );
    expect(
      state.effects.filter((effect) => effect.source === 'equipment:amulet'),
    ).toMatchObject([
      { type: 'gathering-yield', value: 12 },
      { type: 'mining-yield', value: 12 },
    ]);
    const potion = state.effects.find(
      (effect) => effect.source === 'consumable:speed-potion',
    );
    expect(potion).toMatchObject({
      value: 45,
      perStackValue: 15,
      stackCount: 3,
      usableForCooldown: true,
    });
    const elixir = state.effects.find(
      (effect) => effect.source === 'consumable:rare-elixir',
    );
    expect(elixir).toMatchObject({
      value: 40,
      perStackValue: 20,
      stackCount: 2,
    });
    expect(
      state.effects.filter((effect) => effect.source === 'boat'),
    ).toMatchObject([
      { type: 'money', value: 34, validTill: null },
      { type: 'cooldown', value: 30, validTill: null },
      { type: 'rareness', value: 4, validTill: null },
    ]);
  });

  test('parses extended prestige and pet buff sources', () => {
    const message =
      'бафи: ✦ЕП1 +6%хутро,+6%XP,+2%рідк | 🦦+3%хутро | 🐱+4%рідк | 🐸-5%кд | 🦆+6%XP';
    const meaning = extractBuffsSummaryMeaning(
      message,
      '2026-08-17T10:00:00.000Z',
    );
    const state = meaning?.state as PlayerBuffsState;

    expect(
      state.effects.filter(
        (effect) => effect.source === 'profile:extended-prestige',
      ),
    ).toMatchObject([
      { type: 'money', value: 6, sourceLabel: '✦ЕП1' },
      { type: 'xp', value: 6, sourceLabel: '✦ЕП1' },
      { type: 'rareness', value: 2, sourceLabel: '✦ЕП1' },
    ]);
    expect(
      state.effects
        .filter((effect) => effect.source.startsWith('pet:'))
        .map(({ source, type, value }) => ({ source, type, value })),
    ).toEqual([
      { source: 'pet:otter', type: 'money', value: 3 },
      { source: 'pet:cat', type: 'rareness', value: 4 },
      { source: 'pet:frog', type: 'cooldown', value: 5 },
      { source: 'pet:duck', type: 'xp', value: 6 },
    ]);
  });
});
