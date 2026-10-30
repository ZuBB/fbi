import { describe, expect, test } from 'bun:test';

import { detectEventTwoDayTournamentDetector } from '../detect-event-two-day-tournament.detector.js';

describe('two-day event detector', () => {
  test.each([
    [
      '🌊',
      'Нова подія: Штиль! Кулдаун рибалки -30%! | Залишилось: 47г 32хв | !подія',
    ],
    ['🌊', 'Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв'],
    // Observed in chat; the detector once required other emojis for these.
    [
      '🏆',
      'Нова подія: Рибальський турнір! +50% хутро | Залишилось: 47г 52хв | !подія',
    ],
    [
      '🏆',
      'Рибальський турнір: +50% хутро за всю рибу! Хто спіймає найбільше? | 🥇gazdazubb(45) | Залишилось: 1г 47хв',
    ],
    [
      '⛈️',
      'Шторм: Подвійний дроп з моря! Плавання дає 2x хутро. | 🥇gazdazubb(1139) | Залишилось: 8г 30хв',
    ],
    [
      '⛏️✨',
      'Золота лихоманка: Шахта дає подвійні ресурси! | 🥇gazdazubb(13) | Залишилось: 47г 8хв',
    ],
    [
      '🎃',
      'Фестиваль врожаю: Овочі дозрівають удвічі швидше! Подвійний дроп насіння. | Залишилось: 47г 59хв',
    ],
    [
      '🎃',
      'Нова подія: Фестиваль врожаю! Овочі дозрівають удвічі швидше! Подвійний дроп насіння. | Залишилось: 47г 30хв | !подія',
    ],
    [
      '☀️',
      'Спокійний день: Без активних подій — просто гарний день для рибалки. | Залишилось: 47г 59хв',
    ],
  ])('recognizes a %s event by its name: %s', (emoji, message) => {
    expect(detectEventTwoDayTournamentDetector.check(message, emoji)).toBe(
      true,
    );
    expect(detectEventTwoDayTournamentDetector.check(message, null)).toBe(true);
  });

  test.each([
    'Штиль: Кулдаун рибалки -30%!',
    'Рибальський турнір! +50% хутро | Залишилось: 47г 52хв | !подія',
    'Невідома подія: +30%! | Залишилось: 26г 27хв',
    'Порада: Штиль | Залишилось: 26г 27хв',
  ])('ignores %s', (message) => {
    expect(detectEventTwoDayTournamentDetector.check(message, '🌊')).toBe(
      false,
    );
  });
});
