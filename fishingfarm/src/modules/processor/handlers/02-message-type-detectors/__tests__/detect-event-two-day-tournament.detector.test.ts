import { describe, expect, test } from 'bun:test';

import { detectEventTwoDayTournamentDetector } from '../detect-event-two-day-tournament.detector.js';

describe('two-day event detector', () => {
  test('recognizes calm announcements and status replies with the observed wave marker', () => {
    for (const message of [
      'Нова подія: Штиль! Кулдаун рибалки -30%! | Залишилось: 47г 32хв | !подія',
      'Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв',
    ]) {
      expect(detectEventTwoDayTournamentDetector.check(message, '🌊')).toBe(
        true,
      );
      expect(detectEventTwoDayTournamentDetector.check(message, '💰')).toBe(
        false,
      );
    }
    expect(
      detectEventTwoDayTournamentDetector.check(
        'Штиль: Кулдаун рибалки -30%!',
        '🌊',
      ),
    ).toBe(false);
  });

  test('requires a new-event announcement and matching emoji/name pair', () => {
    const announcement =
      'Нова подія: Рибальський турнір! +50% хутро | Залишилось: 47г 52хв | !подія';
    expect(detectEventTwoDayTournamentDetector.check(announcement, '🎣')).toBe(
      true,
    );
    expect(detectEventTwoDayTournamentDetector.check(announcement, '💰')).toBe(
      false,
    );
    expect(
      detectEventTwoDayTournamentDetector.check(
        announcement.replace('Нова подія: ', ''),
        '🎣',
      ),
    ).toBe(false);
  });
});
