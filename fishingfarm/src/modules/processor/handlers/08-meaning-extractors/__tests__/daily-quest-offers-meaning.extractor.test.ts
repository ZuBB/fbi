import { describe, expect, test } from 'bun:test';

import { extractDailyQuestOffersMeaning } from '../daily-quest-offers-meaning.extractor.js';

describe('extractDailyQuestOffersMeaning', () => {
  test('reads every offer with its reward', () => {
    expect(
      extractDailyQuestOffersMeaning(
        "Дейлі квести: 1. Спіймай епічну рибу (360💰) | 2. Видобути 10 каменю (480💰) | 3. Накопати 3 черв'яки (210💰) — !дейлі <номер>",
      ),
    ).toEqual({
      objectType: 'daily-quest-offers',
      state: {
        offers: [
          { number: 1, title: 'Спіймай епічну рибу', reward: 360 },
          { number: 2, title: 'Видобути 10 каменю', reward: 480 },
          { number: 3, title: "Накопати 3 черв'яки", reward: 210 },
        ],
      },
    });
  });

  test('keeps titles with symbols and leaves out offers it cannot read', () => {
    expect(
      extractDailyQuestOffersMeaning(
        'Дейлі квести: 1. Виплив і привези 10+ риб (480💰) | 2. Щось нове | 3. Наповни човен повністю (900💰) — !дейлі <номер>',
      )?.state,
    ).toEqual({
      offers: [
        { number: 1, title: 'Виплив і привези 10+ риб', reward: 480 },
        { number: 3, title: 'Наповни човен повністю', reward: 900 },
      ],
    });
  });

  test('ignores other messages', () => {
    expect(
      extractDailyQuestOffersMeaning(
        'Спіймай 8 риб — 1/8 (відмінити: !дейлі відмінити)',
      ),
    ).toBeNull();
  });
});
