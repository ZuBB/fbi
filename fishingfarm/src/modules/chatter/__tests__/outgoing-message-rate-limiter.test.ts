import { describe, expect, test } from 'bun:test';

import { OutgoingMessageRateLimiter } from '../outgoing-message-rate-limiter.js';

describe('OutgoingMessageRateLimiter', () => {
  test('allows only one outgoing message per interval', async () => {
    let nowMs = 10_000;
    const sleeps: number[] = [];
    const limiter = new OutgoingMessageRateLimiter(2000, {
      nowMs: () => nowMs,
      async sleep(ms) {
        sleeps.push(ms);
        nowMs += ms;
      },
    });

    await limiter.waitForTurn();
    await limiter.waitForTurn();

    nowMs += 250;
    await limiter.waitForTurn();

    expect(sleeps).toEqual([2000, 1750]);
  });

  test('serializes concurrent waiters', async () => {
    let nowMs = 10_000;
    const sleeps: number[] = [];
    const limiter = new OutgoingMessageRateLimiter(2000, {
      nowMs: () => nowMs,
      async sleep(ms) {
        sleeps.push(ms);
        nowMs += ms;
      },
    });

    await Promise.all([
      limiter.waitForTurn(),
      limiter.waitForTurn(),
      limiter.waitForTurn(),
    ]);

    expect(sleeps).toEqual([2000, 2000]);
  });
});
