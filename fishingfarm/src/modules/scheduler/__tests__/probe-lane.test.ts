import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { outgoingCommands } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler, TWITCH_TIMEOUT_PAUSE } from '../index.js';

const PLAYER = '@gazdazubb';
const T0 = Date.parse('2026-11-18T10:00:00.000Z');

describe('the mute probe lane', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let nowMs: number;
  let scheduler: MessageScheduler;

  beforeEach(() => {
    db = createInMemoryDatabase();
    nowMs = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
  });

  afterEach(() => closeInMemoryDatabase(db));

  const enqueueProbe = (notBeforeMs = T0): string =>
    scheduler.probe.appendMessage({
      message: '!гайд test-at-start',
      playerId: PLAYER,
      notBefore: new Date(notBeforeMs),
      expiresAt: new Date(notBeforeMs + 8_000),
    });

  test('passes a mute pause that holds every other lane', async () => {
    scheduler.emergency.appendMessage({ message: 'вугор', playerId: PLAYER });
    scheduler.urgent.appendMessage({ message: 'р', playerId: PLAYER });
    const probe = enqueueProbe();
    await scheduler.pauseAllUntil(
      BotsMessageType.FISHING_MUTE_PENALTY,
      new Date(T0 + 60_000),
      PLAYER,
    );
    await scheduler.pauseAllUntil(
      TWITCH_TIMEOUT_PAUSE,
      new Date(T0 + 60_000),
      PLAYER,
    );

    expect((await scheduler.claimNext(PLAYER))?.id).toBe(probe);
    expect(await scheduler.claimNext(PLAYER)).toBeNull();
  });

  test('stays behind any other hard pause', async () => {
    enqueueProbe();
    await scheduler.pauseAllUntil(
      BotsMessageType.FISHING_MUTE_PENALTY,
      new Date(T0 + 60_000),
      PLAYER,
    );
    await scheduler.pauseAllUntil(
      'twitch-refusal',
      new Date(T0 + 3_600_000),
      PLAYER,
    );

    expect(await scheduler.claimNext(PLAYER)).toBeNull();
  });

  test('waits for its time and goes after other work', async () => {
    const probe = enqueueProbe(T0 + 10_000);
    const cast = scheduler.urgent.appendMessage({
      message: 'р',
      playerId: PLAYER,
    });

    expect((await scheduler.claimNext(PLAYER))?.id).toBe(cast);
    expect(await scheduler.claimNext(PLAYER)).toBeNull();
    nowMs = T0 + 10_000;
    expect((await scheduler.claimNext(PLAYER))?.id).toBe(probe);
  });

  test('takes the first refusal as its result, without retrying', async () => {
    enqueueProbe();
    const claimed = await scheduler.claimNext(PLAYER);
    if (!claimed) throw new Error('expected the probe');
    scheduler.markFailed(
      claimed,
      'Message dropped: msg_timedout (You are timed out for 50 more seconds.)',
    );

    expect(
      db
        .select({
          status: outgoingCommands.status,
          attempts: outgoingCommands.attempt_count,
          error: outgoingCommands.last_error,
        })
        .from(outgoingCommands)
        .all(),
    ).toEqual([
      {
        status: 'failed',
        attempts: 1,
        error:
          'Message dropped: msg_timedout (You are timed out for 50 more seconds.)',
      },
    ]);
  });
});
