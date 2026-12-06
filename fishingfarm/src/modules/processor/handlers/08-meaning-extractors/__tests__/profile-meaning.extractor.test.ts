import { describe, expect, test } from 'bun:test';

import { PLAYER_PROFILE_STATE } from '../../../../../shared/protocol/current-buffs.js';
import { extractProfileMeaning } from '../profile-meaning.extractor.js';

describe('extractProfileMeaning', () => {
  test.each([
    [
      '★23 ✦1 Lv.10 Бог рибалки (60677/58000xp) | 👑Герцог | 🌕Хранитель ліхтарів',
      { prestigeLevel: 23, extendedPrestigeLevel: 1, level: 10, xp: 60677 },
    ],
    [
      'Lv.9 Легенда (37013/50000xp) | Вудка Посейдона',
      { prestigeLevel: 0, extendedPrestigeLevel: 0, level: 9, xp: 37013 },
    ],
    [
      '🏆 Lv.14 Архімаг (110120/112500xp) | 954🏮 | 🐸 Блискавка',
      { prestigeLevel: 0, extendedPrestigeLevel: 0, level: 14, xp: 110120 },
    ],
    [
      '🏆 ★26 ✦1 Lv.13 Завойовник (107227/95000xp) | 👑Герцог',
      { prestigeLevel: 26, extendedPrestigeLevel: 1, level: 13, xp: 107227 },
    ],
    [
      'Lv.9 Легенда | Вудка Посейдона',
      { prestigeLevel: 0, extendedPrestigeLevel: 0, level: 9, xp: null },
    ],
  ])('reads %s', (message, state) => {
    expect(extractProfileMeaning(message)).toEqual({
      objectType: PLAYER_PROFILE_STATE,
      state,
    });
  });

  test('ignores other messages', () => {
    expect(extractProfileMeaning('бафи: ✦ЕП1 +6%хутро')).toBeNull();
  });
});
