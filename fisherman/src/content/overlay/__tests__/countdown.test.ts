// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import { getCountdownDisplay } from '../countdown';

const NOW = Date.parse('2026-08-01T12:00:00.000Z');
const afterSeconds = (seconds: number): string => new Date(NOW + seconds * 1000).toISOString();

describe('next-command countdown', () => {
  test.each([
    [301, '5:00'],
    [300, '5:00'],
    [61, '1:01'],
    [60, '1:00'],
    [9, '0:09'],
  ] as [number, string][])('formats %i seconds as %s', (
    seconds: number,
    expected: string,
  ) => {
    expect(getCountdownDisplay(afterSeconds(seconds), NOW)).toEqual({
      text: expected,
      expired: false,
    });
  });

  test('rounds a partial remaining second up', () => {
    expect(getCountdownDisplay(new Date(NOW + 1).toISOString(), NOW).text).toBe('0:01');
  });

  test('stops at zero for expired, missing, and invalid deadlines', () => {
    expect(getCountdownDisplay(afterSeconds(0), NOW)).toEqual({ text: '0:00', expired: true });
    expect(getCountdownDisplay(null, NOW)).toEqual({ text: '0:00', expired: true });
    expect(getCountdownDisplay('invalid', NOW)).toEqual({ text: '0:00', expired: true });
  });
});
