import { describe, expect, test } from 'bun:test';

import {
  describeSendError,
  readTimedOutSeconds,
  toTimeoutPause,
} from '../decisions/twitch-timeout.decision.js';

const NOW = Date.parse('2026-11-18T10:00:00.000Z');

describe('Twitch timeout notices', () => {
  test('read the seconds left', () => {
    expect(readTimedOutSeconds('You are timed out for 287 more seconds.')).toBe(
      287,
    );
    expect(readTimedOutSeconds('You are timed out for 0 more seconds.')).toBe(
      0,
    );
    expect(readTimedOutSeconds('You are timed out.')).toBeNull();
  });

  test('pause the player for those seconds and one more', () => {
    expect(
      toTimeoutPause('You are timed out for 287 more seconds.', NOW),
    ).toEqual({
      seconds: 287,
      fallback: false,
      until: new Date(NOW + 288_000),
    });
  });

  test('fall back to a minute when no seconds are named', () => {
    expect(toTimeoutPause('You are timed out.', NOW)).toEqual({
      seconds: 60,
      fallback: true,
      until: new Date(NOW + 61_000),
    });
  });

  test("keep Twitch's text with a dropped message", () => {
    const dropped = new Error('Message dropped: msg_timedout', {
      cause: {
        reason: 'msg_timedout',
        systemMessage: 'You are timed out for 287 more seconds.',
      },
    });

    expect(describeSendError(dropped)).toBe(
      'Message dropped: msg_timedout (You are timed out for 287 more seconds.)',
    );
    expect(describeSendError(new Error('Connection closed'))).toBe(
      'Connection closed',
    );
  });
});
