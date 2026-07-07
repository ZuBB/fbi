import { describe, expect, test } from 'bun:test';

import { formatLocalTimestamp } from '../logger.js';

describe('formatLocalTimestamp', () => {
  test('formats compact local time without year or timezone offset', () => {
    const timestamp = formatLocalTimestamp(new Date(2026, 6, 7, 4, 44, 40, 9));

    expect(timestamp).toBe('07-07T04:44:40.009');
    expect(timestamp.endsWith('Z')).toBe(false);
  });
});
