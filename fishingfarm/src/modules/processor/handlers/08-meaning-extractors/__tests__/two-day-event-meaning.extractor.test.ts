import { describe, expect, test } from 'bun:test';

import { extractTwoDayEventMeaning } from '../two-day-event-meaning.extractor.js';

const observedAt = '2026-10-04T21:32:15.140Z';

describe('two-day event meaning', () => {
  test.each([
    ['Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв', 30],
    [
      'Нова подія: Штиль! Кулдаун рибалки -30%! | Залишилось: 26г 27хв | !подія',
      30,
    ],
    ['Штиль: Кулдаун рибалки -20%! Лови частіше! | Залишилось: 26г 27хв', 20],
  ])('recovers event expiry and cooldown cut from %s', (message, percent) => {
    expect(extractTwoDayEventMeaning(message, observedAt)).toEqual({
      objectType: 'two-day-event',
      state: {
        name: 'Штиль',
        observedAt,
        validTill: '2026-10-05T23:59:15.140Z',
        cooldownPercent: percent,
      },
    });
  });

  test.each([
    [
      'Фестиваль врожаю',
      'Фестиваль врожаю: Овочі дозрівають удвічі швидше! Подвійний дроп насіння. | Залишилось: 26г 27хв',
    ],
    [
      'Спокійний день',
      'Спокійний день: Без активних подій — просто гарний день для рибалки. | Залишилось: 26г 27хв',
    ],
  ])('names the %s event', (name, message) => {
    expect(extractTwoDayEventMeaning(message, observedAt)).toEqual({
      objectType: 'two-day-event',
      state: { name, observedAt, validTill: '2026-10-05T23:59:15.140Z' },
    });
  });

  test.each([
    'Штиль: Кулдаун рибалки -30%!',
    'Штиль: Кулдаун рибалки -30%! | Залишилось: 0хв',
    'Невідома подія: +30%! | Залишилось: 26г 27хв',
    'Порада: Штиль | Залишилось: 26г 27хв',
  ])('ignores incomplete or unrelated messages: %s', (message) => {
    expect(extractTwoDayEventMeaning(message, observedAt)).toBeNull();
  });
});
