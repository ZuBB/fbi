import { describe, expect, test } from 'bun:test';

import { detectEventTwoDayTournamentDetector } from '../detect-event-two-day-tournament.detector.js';

describe('two-day event detector', () => {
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
