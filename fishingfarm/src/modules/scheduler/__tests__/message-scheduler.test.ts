import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createDrizzleDatabase,
  type AppDatabase,
} from '../../../infra/db/client.js';
import { runDatabaseMigrations } from '../../../infra/db/migrate.js';
import { StatesRepository } from '../../../infra/db/repositories/states-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { PLAYER_WATER_POSITION_STATE } from '../../../shared/protocol/player-water-position.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../message-scheduler.js';

const logger = createNoopLogger();

describe('MessageScheduler', () => {
  let db: AppDatabase;
  let nowMs: number;
  let scheduler: MessageScheduler;

  beforeEach(() => {
    db = createInMemoryDatabase();
    nowMs = new Date('2026-07-10T10:00:00.000Z').getTime();
    scheduler = new MessageScheduler(db, logger, () => nowMs);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('uses strict urgent prepend and FIFO append', async () => {
    scheduler.urgent.appendMessage('tail-1');
    scheduler.urgent.appendMessage('tail-2');
    scheduler.urgent.prependMessageToHead('head-1');
    scheduler.urgent.prependMessageToHead('head-2');

    const messages: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const next = await scheduler.claimNext();
      expect(next).not.toBeNull();
      messages.push(next!.message);
      scheduler.markSent(next!);
      nowMs += 2_000;
    }

    expect(messages).toEqual(['head-2', 'head-1', 'tail-1', 'tail-2']);
  });

  test('gates water-required commands without blocking unrelated work', async () => {
    const states = new StatesRepository(db);
    await states.upsertPlayerState({
      changedAt: new Date(nowMs).toISOString(),
      objectType: PLAYER_WATER_POSITION_STATE,
      player: '@gazdazubb',
      state: JSON.stringify({
        position: 'shore',
        observedAt: new Date(nowMs).toISOString(),
        evidence: 'pushed-to-shore',
      }),
    });
    scheduler.urgent.appendMessage({
      message: 'р',
      requiredPosition: 'water',
    });
    scheduler.urgent.appendMessage('розвідка');

    expect((await scheduler.claimNext())?.message).toBe('розвідка');
    expect(await scheduler.claimNext()).toBeNull();

    await states.upsertPlayerState({
      changedAt: new Date(nowMs + 1).toISOString(),
      objectType: PLAYER_WATER_POSITION_STATE,
      player: '@gazdazubb',
      state: JSON.stringify({
        position: 'water',
        observedAt: new Date(nowMs + 1).toISOString(),
        evidence: 'boat-left-marina',
      }),
    });
    expect((await scheduler.claimNext())?.message).toBe('р');
  });

  test('uses numeric ordinal priority and FIFO ties', async () => {
    scheduler.ordinal.appendMessage('default');
    scheduler.ordinal.appendMessage('priority-2-first', 2);
    scheduler.ordinal.appendMessage('priority-2-second', 2);
    scheduler.ordinal.appendMessage('priority-0', 0);

    const messages: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const next = await scheduler.claimNext();
      messages.push(next!.message);
      scheduler.markSent(next!);
      nowMs += 2_000;
    }

    expect(messages).toEqual([
      'priority-0',
      'priority-2-first',
      'priority-2-second',
      'default',
    ]);
  });

  test('reconsiders a due timed message when urgent takes its opportunity', async () => {
    const scheduledAt = new Date(nowMs);
    scheduler.timed.scheduleMessage(
      'timed',
      { schedule: { type: 'once', at: scheduledAt } },
      ({ occurrenceId }) => {
        scheduler.urgent.appendMessage({
          message: 'timed',
          originOccurrenceId: occurrenceId,
        });
      },
    );
    scheduler.urgent.appendMessage('urgent');
    scheduler.materializeDueActions();

    const first = await scheduler.claimNext();
    expect(first?.message).toBe('urgent');
    scheduler.markSent(first!);
    nowMs += 2_000;

    const second = await scheduler.claimNext();
    expect(second?.message).toBe('timed');
  });

  test('schedules a timed message relative to the current time in seconds', () => {
    scheduler.timed.scheduleMessageAfterSeconds('later', 3, () => {});

    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 3_000));
    expect(() =>
      scheduler.timed.scheduleMessageAfterSeconds('bad', 1.5, () => {}),
    ).toThrow('non-negative integer');
  });

  test('rejects consecutive duplicate text sent less than 30 seconds ago', async () => {
    scheduler.ordinal.appendMessage('same', 0);
    const sent = await scheduler.claimNext();
    scheduler.markSent(sent!);
    nowMs += 2_000;

    scheduler.urgent.appendMessage('same');
    scheduler.ordinal.appendMessage('different', 0);

    const next = await scheduler.claimNext();
    expect(next?.message).toBe('different');
    expect(scheduler.urgent.list()).toHaveLength(0);
  });

  test('allows consecutive duplicate text after 30 seconds', async () => {
    scheduler.ordinal.appendMessage('same', 0);
    const sent = await scheduler.claimNext();
    scheduler.markSent(sent!);
    nowMs += 30_000;

    scheduler.urgent.appendMessage('same');

    const next = await scheduler.claimNext();
    expect(next?.message).toBe('same');
  });

  test('cancels a series and derived pending messages by occurrence id', async () => {
    const occurrence = scheduler.timed.scheduleMessage(
      'series',
      {
        id: 'series-1',
        schedule: { type: 'series', everySeconds: 1, startAt: new Date(nowMs) },
      },
      () => {},
    );
    scheduler.urgent.appendMessage({
      message: 'derived',
      originOccurrenceId: occurrence.occurrenceId,
      originSeriesId: 'series-1',
    });

    expect(
      scheduler.timed.cancelSeriesByOccurrenceId(occurrence.occurrenceId),
    ).toBe('removed');
    expect(scheduler.timed.list()).toHaveLength(0);
    expect(scheduler.urgent.list()).toHaveLength(0);
    expect(() =>
      scheduler.timed.scheduleMessage(
        'again',
        { id: 'series-1', schedule: { type: 'series', everySeconds: 1 } },
        () => {},
      ),
    ).toThrow('permanently cancelled');
  });

  test('allows explicitly renewable schedules to reuse a cancelled id', () => {
    scheduler.timed.scheduleMessage(
      'renewable',
      {
        id: 'renewable-1',
        schedule: { type: 'once', at: new Date(nowMs - 1_000) },
      },
      () => {},
    );
    expect(scheduler.timed.remove('renewable-1')).toBe('removed');

    expect(
      scheduler.timed.scheduleMessage(
        'renewed',
        {
          id: 'renewable-1',
          reviveCancelled: true,
          schedule: { type: 'once', at: new Date(nowMs + 1_000) },
        },
        () => {},
      ),
    ).toMatchObject({
      id: 'renewable-1',
      message: expect.objectContaining({ message: 'renewed' }),
      nextAt: new Date(nowMs + 1_000),
    });
  });

  test('pause prevents selection until resume', async () => {
    scheduler.ordinal.appendMessage('waiting');
    scheduler.pause('maintenance');
    expect(await scheduler.claimNext()).toBeNull();
    await scheduler.resume('maintenance');
    expect((await scheduler.claimNext())?.message).toBe('waiting');
  });

  test('emergency messages remain available while normal queues are paused', async () => {
    scheduler.urgent.appendMessage('normal');
    const emergencyId = scheduler.emergency.appendMessage('answer');
    scheduler.pause('fishing-police');

    const answer = await scheduler.claimNext();

    expect(answer).toMatchObject({
      id: emergencyId,
      message: 'answer',
      source: 'emergency',
    });
    scheduler.markSent(answer!);
    nowMs += 2_000;
    expect(await scheduler.claimNext()).toBeNull();
    await scheduler.resume('fishing-police');
    expect((await scheduler.claimNext())?.message).toBe('normal');
  });

  test('hard pause blocks every lane, survives recreation, and releases queued work', async () => {
    scheduler.emergency.appendMessage('emergency');
    scheduler.urgent.appendMessage('urgent');
    scheduler.ordinal.appendMessage('ordinary');
    await scheduler.pauseAllUntil('mute', new Date(nowMs + 60_000));

    expect(await scheduler.claimNext()).toBeNull();
    expect(scheduler.inspect().emergency[0]?.blockedBy).toEqual(['pause:mute']);
    expect(scheduler.inspect().nextCandidate).toBeNull();

    const recreated = new MessageScheduler(db, logger, () => nowMs);
    expect(await recreated.claimNext()).toBeNull();

    nowMs += 60_000;
    expect((await recreated.claimNext())?.message).toBe('emergency');
  });

  test('hard pause advances recurring schedules without materializing missed occurrences', async () => {
    await scheduler.pauseAllUntil('mute', new Date(nowMs + 5 * 60_000));
    scheduler.timed.scheduleMessage(
      'repeat',
      {
        id: 'repeat-during-mute',
        schedule: {
          type: 'series',
          everySeconds: 60,
          startAt: new Date(nowMs + 30_000),
        },
      },
      () => {},
    );

    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 30_000));

    nowMs += 5 * 60_000;
    expect(scheduler.materializeDueActions()).toBe(0);
    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 30_000));
    expect(scheduler.listLane('timed')).toHaveLength(0);

    nowMs += 30_000;
    expect(scheduler.materializeDueActions()).toBe(1);
    expect(scheduler.listLane('timed')).toHaveLength(1);
  });

  test('stores and retries emergency messages in the consolidated command table', async () => {
    const id = scheduler.emergency.appendMessage('answer');
    const claimed = await scheduler.claimNext();
    scheduler.markFailed(claimed!, 'temporary');

    const normalCount = db.$client
      .query<{ count: number }, []>(
        "SELECT count(*) AS count FROM outgoing_commands WHERE lane <> 'emergency'",
      )
      .get()!.count;
    const emergency = db.$client
      .query<
        {
          attempt_count: number;
          next_attempt_at: string | null;
          status: string;
        },
        []
      >(`
      SELECT attempt_count, next_attempt_at, status
      FROM outgoing_commands WHERE lane = 'emergency'
    `)
      .get();

    expect(id).toStartWith('out:');
    expect(normalCount).toBe(0);
    expect(emergency).toMatchObject({ attempt_count: 1, status: 'pending' });
    expect(emergency?.next_attempt_at).not.toBeNull();
    nowMs += 1_000;
    expect((await scheduler.claimNext())?.id).toBe(id);
  });

  test('recovers emergency claims and supports uncertain-delivery administration', async () => {
    const id = scheduler.emergency.appendMessage('answer');
    const claimed = await scheduler.claimNext();
    const restarted = new MessageScheduler(db, logger, () => nowMs);
    restarted.recoverClaims();

    expect((await restarted.claimNext())?.id).toBe(id);
    restarted.markDeliveryUnknown(claimed!, 'unknown');
    expect(restarted.retryDeliveryUnknown(id)).toBe(true);
    expect((await restarted.claimNext())?.id).toBe(id);
  });

  test('removes pending emergency messages and inspects their pause eligibility', async () => {
    const removedId = scheduler.emergency.appendMessage('remove');
    expect(await scheduler.remove(removedId)).toBe('removed');
    const id = scheduler.emergency.appendMessage('answer');
    scheduler.pause('fishing-police');

    const inspection = scheduler.inspect();

    expect(inspection.nextCandidate).toMatchObject({
      id,
      backend: 'emergency',
    });
    expect(inspection.emergency[0]?.blockedBy).toEqual([]);
    expect(inspection.paused).toMatchObject([{ reason: 'fishing-police' }]);
  });

  test('materializes every missed series occurrence within the 15 minute horizon', () => {
    scheduler.timed.scheduleMessage(
      'series',
      {
        id: 'missed-series',
        schedule: {
          type: 'series',
          everySeconds: 60,
          startAt: new Date(nowMs - 20 * 60_000),
        },
      },
      () => {},
    );

    scheduler.materializeDueActions();
    const count = db.$client
      .query<{ count: number }, []>(`
      SELECT count(*) AS count FROM outgoing_commands
      WHERE lane = 'timed' AND origin_series_id = 'missed-series'
    `)
      .get()!.count;

    expect(count).toBe(16);
  });

  test('persists occurrences materialized while dispatch is paused', async () => {
    scheduler.timed.scheduleMessage(
      'series',
      {
        id: 'paused-series',
        schedule: {
          type: 'series',
          everySeconds: 60,
          startAt: new Date(nowMs + 60_000),
        },
      },
      () => {},
    );
    scheduler.pause('maintenance');
    nowMs += 3 * 60_000;
    scheduler.materializeDueActions();

    await scheduler.resume('maintenance');

    const count = db.$client
      .query<{ count: number }, []>(`
      SELECT count(*) AS count FROM outgoing_commands
      WHERE lane = 'timed' AND origin_series_id = 'paused-series'
    `)
      .get()!.count;
    expect(count).toBe(3);
  });

  test('validates ordinal priorities and series seconds', () => {
    expect(() => scheduler.ordinal.appendMessage('bad', 10 as never)).toThrow(
      '0 through 9',
    );
    expect(() =>
      scheduler.timed.scheduleMessage(
        'bad series',
        { id: 'bad-series', schedule: { type: 'series', everySeconds: 0 } },
        () => {},
      ),
    ).toThrow('at least 1');
  });

  test('inspect returns normalized read-only backend state and next candidate', () => {
    const ordinalId = scheduler.ordinal.appendMessage('ordinary', 2);
    const urgentId = scheduler.urgent.appendMessage('urgent');
    scheduler.timed.scheduleMessage(
      'future',
      { schedule: { type: 'once', at: new Date(nowMs + 60_000) } },
      () => {},
    );

    const inspection = scheduler.inspect();

    expect(inspection.nextCandidate).toMatchObject({
      id: urgentId,
      backend: 'urgent',
    });
    expect(inspection.urgent[0]).toMatchObject({ id: urgentId, blockedBy: [] });
    expect(inspection.ordinal[0]).toMatchObject({
      id: ordinalId,
      priority: 2,
      blockedBy: ['urgent-precedence'],
    });
    expect(inspection.timed[0]).toMatchObject({
      backend: 'timed',
      blockedBy: ['not-due', 'urgent-precedence'],
    });
    expect(scheduler.urgent.list()).toHaveLength(1);
  });

  test('holds uncertain delivery until explicit administrative retry', async () => {
    const id = scheduler.ordinal.appendMessage('uncertain');
    const claimed = await scheduler.claimNext();
    scheduler.markDeliveryUnknown(claimed!, 'connection lost after write');

    expect(await scheduler.claimNext()).toBeNull();
    expect(scheduler.retryDeliveryUnknown(id)).toBe(true);
    expect((await scheduler.claimNext())?.message).toBe('uncertain');
  });

  test('does not release a claim after its status changed', async () => {
    const id = scheduler.ordinal.appendMessage('uncertain');
    const claimed = await scheduler.claimNext();
    scheduler.markDeliveryUnknown(claimed!, 'write outcome unknown');

    scheduler.releaseClaim(claimed!, 'late connection event');

    expect(scheduler.retryDeliveryUnknown(id)).toBe(true);
    const retried = await scheduler.claimNext();
    expect(retried?.attemptCount).toBe(1);
  });

  test('releases a pre-transmission claim without consuming an attempt', async () => {
    scheduler.ordinal.appendMessage('not written');
    const first = await scheduler.claimNext();
    expect(first?.attemptCount).toBe(1);
    scheduler.releaseClaim(first!, 'connection changed before transmission');

    const second = await scheduler.claimNext();
    expect(second?.message).toBe('not written');
    expect(second?.attemptCount).toBe(1);
  });

  test('records timed uncertain delivery and advances its occurrence', async () => {
    scheduler.timed.scheduleMessage(
      'timed uncertain',
      {
        id: 'timed-uncertain',
        schedule: { type: 'once', at: new Date(nowMs) },
      },
      () => {},
    );
    scheduler.materializeDueActions();
    const claimed = await scheduler.claimNext();
    scheduler.markDeliveryUnknown(claimed!, 'acknowledgement lost');

    expect(await scheduler.claimNext()).toBeNull();
    const row = db.$client
      .query<{ status: string; last_error: string }, []>(`
      SELECT status, last_error FROM outgoing_commands
      WHERE status = 'delivery_unknown' LIMIT 1
    `)
      .get();
    expect(row).toEqual({
      status: 'delivery_unknown',
      last_error: 'acknowledgement lost',
    });
  });

  test('idempotently returns an existing command for the same occurrence', () => {
    const input = {
      message: 'profile filler',
      originOccurrenceId: 'filler:scout:2026-07-30T12:00:00.000Z',
    };

    const first = scheduler.urgent.appendMessage(input);
    const second = scheduler.urgent.appendMessage(input);

    expect(second).toBe(first);
    expect(scheduler.urgent.list()).toHaveLength(1);
  });

  test('allows only one claim across separate SQLite connections', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'scheduler-claim-'));
    const filename = path.join(directory, 'scheduler.sqlite');
    const first = createDrizzleDatabase(
      new Database(filename, { create: true, strict: true }),
    );
    runDatabaseMigrations(first);
    const second = createDrizzleDatabase(
      new Database(filename, { create: true, strict: true }),
    );
    try {
      const producer = new MessageScheduler(first, logger, () => nowMs);
      const competing = new MessageScheduler(second, logger, () => nowMs);
      producer.urgent.appendMessage('only once');

      const claims = await Promise.all([
        producer.claimNext(),
        competing.claimNext(),
      ]);

      expect(claims.filter(Boolean)).toHaveLength(1);
    } finally {
      first.$client.close();
      second.$client.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test('processes sent outcomes once after a Twitch acknowledgement', async () => {
    const delivered: string[] = [];
    scheduler.onSent((message): void => {
      delivered.push(message.message);
    });
    scheduler.urgent.appendMessage('confirmed');
    const claimed = await scheduler.claimNext();
    scheduler.markSent(claimed!);

    expect(scheduler.processSentOutcomes()).toBe(1);
    expect(scheduler.processSentOutcomes()).toBe(0);
    expect(delivered).toEqual(['confirmed']);
  });

  test('correlates recently sent commands by message, channel, and time', async () => {
    scheduler.urgent.appendMessage({ channel: '#target', message: 'return' });
    const sent = await scheduler.claimNext();
    scheduler.markSent(sent!);

    const recentlySent = (overrides: {
      channel?: string;
      message?: string;
      observedAt?: string;
    }): boolean =>
      scheduler.wasCommandDeliveryAttemptedRecently({
        channel: overrides.channel ?? '#target',
        message: overrides.message ?? 'return',
        observedAt:
          overrides.observedAt ?? new Date(nowMs + 30_000).toISOString(),
        withinMs: 30_000,
      });

    expect(recentlySent({})).toBe(true);
    expect(recentlySent({ channel: '#other' })).toBe(false);
    expect(recentlySent({ message: 'different' })).toBe(false);
    expect(
      recentlySent({ observedAt: new Date(nowMs + 30_001).toISOString() }),
    ).toBe(false);
  });

  test('correlates uncertain delivery but not an unattempted command', async () => {
    scheduler.urgent.appendMessage({
      channel: '#uncertain',
      message: 'return',
    });
    scheduler.urgent.appendMessage({ channel: '#pending', message: 'return' });
    const uncertain = await scheduler.claimNext();
    scheduler.markDeliveryUnknown(uncertain!, 'acknowledgement lost');

    const wasAttempted = (channel: string): boolean =>
      scheduler.wasCommandDeliveryAttemptedRecently({
        channel,
        message: 'return',
        observedAt: new Date(nowMs + 1_000).toISOString(),
        withinMs: 30_000,
      });

    expect(wasAttempted('#pending')).toBe(false);
    expect(wasAttempted('#uncertain')).toBe(true);
  });
});
