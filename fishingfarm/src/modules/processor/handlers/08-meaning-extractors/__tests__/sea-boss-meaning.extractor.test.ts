import { describe, expect, test } from 'bun:test';

import {
  extractSeaBossAppearedMeaning,
  extractSeaBossDefeatedMeaning,
  extractSeaBossFledMeaning,
  extractSeaBossHitMeaning,
} from '../sea-boss-meaning.extractor.js';

// Texts as the processor stores them: marker and addressee split off.
// Copied from recorded production chat, July to November 2026.
describe('sea boss meaning', () => {
  test.each([
    [
      'Кракен АТАКУЄ! HP: 25000 | У вас 15 хвилин! Пишіть !атака ⚔️',
      { name: 'Кракен', hp: 25000, minutes: 15 },
    ],
    [
      'Гігантський Восьминіг АТАКУЄ! HP: 3000 | У вас 5 хвилин! Пишіть !атака ⚔️',
      { name: 'Гігантський Восьминіг', hp: 3000, minutes: 5 },
    ],
    [
      '🦈 Акула-Мегалодон АТАКУЄ! HP: 6250 | У вас 15 хвилин! Пишіть !атака ⚔️',
      { name: 'Акула-Мегалодон', hp: 6250, minutes: 15 },
    ],
  ])('reads the announcement %s', (message, state) => {
    expect(extractSeaBossAppearedMeaning(message)?.state).toEqual(state);
  });

  test('reads a hit reply', () => {
    expect(
      extractSeaBossHitMeaning('атакує 🐙 на 370 шкоди! HP: 3130/3500 (89%)')
        ?.state,
    ).toEqual({
      marker: '🐙',
      damage: 370,
      hpLeft: 3130,
      hpMax: 3500,
      percentLeft: 89,
    });
  });

  test('reads a beaten broadcast with its top attackers', () => {
    expect(
      extractSeaBossDefeatedMeaning(
        'Кракен ПЕРЕМОЖЕНИЙ! 🎉 Учасники (5) отримали по 12000💰! Топ: @gazdazubb: 7818шк | @linenmornings: 4410шк | @Dusk_Rue: 4306шк',
      )?.state,
    ).toEqual({
      name: 'Кракен',
      participants: 5,
      rewardEach: 12000,
      top: [
        { login: 'gazdazubb', damage: 7818 },
        { login: 'linenmornings', damage: 4410 },
        { login: 'dusk_rue', damage: 4306 },
      ],
    });
  });

  test.each([
    [
      'Гігантський Восьминіг ВТІК! 0% шкоди 💀',
      {
        name: 'Гігантський Восьминіг',
        damagePercent: 0,
        rewardedFighters: null,
        minHits: null,
        penalizedIdlers: null,
        idlerPenalty: null,
      },
    ],
    [
      'Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀',
      {
        name: 'Морський Змій',
        damagePercent: 33,
        rewardedFighters: 1,
        minHits: 5,
        penalizedIdlers: 1,
        idlerPenalty: 1666,
      },
    ],
    [
      'Морський Змій ВТІК! 95% шкоди | Нагорода 5 бійцям (5+ ударів) 💀',
      {
        name: 'Морський Змій',
        damagePercent: 95,
        rewardedFighters: 5,
        minHits: 5,
        penalizedIdlers: null,
        idlerPenalty: null,
      },
    ],
    [
      'Кракен ВТІК! 4% шкоди | Штраф 2 ледарям (-2500💰) 💀',
      {
        name: 'Кракен',
        damagePercent: 4,
        rewardedFighters: null,
        minHits: null,
        penalizedIdlers: 2,
        idlerPenalty: 2500,
      },
    ],
  ])('reads the fled broadcast %s', (message, state) => {
    expect(extractSeaBossFledMeaning(message)?.state).toEqual(state);
  });

  test('gives up on a line it cannot read', () => {
    expect(extractSeaBossAppearedMeaning('щось інше')).toBeNull();
    expect(extractSeaBossHitMeaning('атакує когось')).toBeNull();
    expect(extractSeaBossDefeatedMeaning('щось інше')).toBeNull();
    expect(extractSeaBossFledMeaning('щось інше')).toBeNull();
  });
});
