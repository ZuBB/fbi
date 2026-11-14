import { describe, expect, test } from 'bun:test';

import { PLAYER_PROFILE_STATE } from '../../../../../shared/protocol/current-buffs.js';
import { extractProfileMeaning } from '../profile-meaning.extractor.js';

describe('extractProfileMeaning', () => {
  test.each([
    [
      '★23 ✦1 Lv.10 Бог рибалки (60677/58000xp) | 👑Герцог | 🌕Хранитель ліхтарів',
      { prestigeLevel: 23, extendedPrestigeLevel: 1, level: 10 },
    ],
    [
      '★★Lv.9 Легенда (21566/50000xp) | 🏰Барон | 🎣 Вудка Посейдона',
      { prestigeLevel: 2, extendedPrestigeLevel: 0, level: 9 },
    ],
    [
      'Lv.9 Легенда (37013/50000xp) | Вудка Посейдона',
      { prestigeLevel: 0, extendedPrestigeLevel: 0, level: 9 },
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
