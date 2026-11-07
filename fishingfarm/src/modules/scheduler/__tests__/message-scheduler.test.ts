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
import { PlayersRepository } from '../../../infra/db/repositories/players-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { FILLER_COMMANDS } from '../../../shared/protocol/commands/filler.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../message-scheduler.js';

const logger = createNoopLogger();
const MAIN = '@gazdazubb';
const registerMain = (db: AppDatabase): void => {
  new PlayersRepository(db).ensure({ login: MAIN, twitchUserId: '1' });
};

describe('MessageScheduler', () => {
  let db: AppDatabase;
  let nowMs: number;
  let scheduler: MessageScheduler;

  beforeEach(() => {
    db = createInMemoryDatabase();
    registerMain(db);
    nowMs = new Date('2026-07-10T10:00:00.000Z').getTime();
    scheduler = new MessageScheduler(db, logger, () => nowMs);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('sends urgent messages in FIFO order', async () => {
    scheduler.urgent.appendMessage('first');
    scheduler.urgent.appendMessage('second');
    scheduler.urgent.appendMessage('third');

    const messages: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const next = await scheduler.claimNext(MAIN);
      expect(next).not.toBeNull();
      messages.push(next!.message);
      scheduler.markSent(next!);
      nowMs += 2_000;
    }

    expect(messages).toEqual(['first', 'second', 'third']);
  });

  test('rejects consecutive duplicate text sent less than 30 seconds ago', async () => {
    scheduler.urgent.appendMessage('same');
    const sent = await scheduler.claimNext(MAIN);
    scheduler.markSent(sent!);
    nowMs += 2_000;

    scheduler.urgent.appendMessage('same');
    scheduler.urgent.appendMessage('different');

    const next = await scheduler.claimNext(MAIN);
    expect(next?.message).toBe('different');
    expect(scheduler.urgent.list()).toHaveLength(0);
  });

  test('allows consecutive duplicate text after 30 seconds', async () => {
    scheduler.urgent.appendMessage('same');
    const sent = await scheduler.claimNext(MAIN);
    scheduler.markSent(sent!);
    nowMs += 30_000;

    scheduler.urgent.appendMessage('same');

    const next = await scheduler.claimNext(MAIN);
    expect(next?.message).toBe('same');
  });

  test('sends a filler before repeating a police answer within 30 seconds', async () => {
    scheduler.emergency.appendMessage({ message: '64', playerId: MAIN });
    scheduler.markSent((await scheduler.claimNext(MAIN))!);
    nowMs += 2_000;
    scheduler.emergency.appendMessage({ message: '64', playerId: MAIN });

    const filler = (await scheduler.claimNext(MAIN))!;
    scheduler.markSent(filler);
    nowMs += 2_000;
    const answer = await scheduler.claimNext(MAIN);

    expect(FILLER_COMMANDS).toContain(filler.message as never);
    expect(answer).toMatchObject({ message: '64', source: 'emergency' });
  });

  test('pause prevents selection until resume', async () => {
    scheduler.urgent.appendMessage('waiting');
    scheduler.pause('maintenance');
    expect(await scheduler.claimNext(MAIN)).toBeNull();
    await scheduler.resume('maintenance');
    expect((await scheduler.claimNext(MAIN))?.message).toBe('waiting');
  });

  test('emergency messages remain available while normal queues are paused', async () => {
    scheduler.urgent.appendMessage('normal');
    const emergencyId = scheduler.emergency.appendMessage('answer');
    scheduler.pause('fishing-police');

    const answer = await scheduler.claimNext(MAIN);

    expect(answer).toMatchObject({
      id: emergencyId,
      message: 'answer',
      source: 'emergency',
    });
    scheduler.markSent(answer!);
    nowMs += 2_000;
    expect(await scheduler.claimNext(MAIN)).toBeNull();
    await scheduler.resume('fishing-police');
    expect((await scheduler.claimNext(MAIN))?.message).toBe('normal');
  });

  test('hard pause blocks every lane, survives recreation, and releases queued work', async () => {
    scheduler.emergency.appendMessage('emergency');
    scheduler.urgent.appendMessage('urgent');
    await scheduler.pauseAllUntil('mute', new Date(nowMs + 60_000));

    expect(await scheduler.claimNext(MAIN)).toBeNull();
    expect(scheduler.inspect().emergency[0]?.blockedBy).toEqual(['pause:mute']);
    expect(scheduler.inspect().nextCandidate).toBeNull();

    const recreated = new MessageScheduler(db, logger, () => nowMs);
    expect(await recreated.claimNext(MAIN)).toBeNull();

    nowMs += 60_000;
    expect((await recreated.claimNext(MAIN))?.message).toBe('emergency');
  });

  test('stores and retries emergency messages in the consolidated command table', async () => {
    const id = scheduler.emergency.appendMessage('answer');
    const claimed = await scheduler.claimNext(MAIN);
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
    expect((await scheduler.claimNext(MAIN))?.id).toBe(id);
  });

  test('recovers emergency claims and supports uncertain-delivery administration', async () => {
    const id = scheduler.emergency.appendMessage('answer');
    const claimed = await scheduler.claimNext(MAIN);
    const restarted = new MessageScheduler(db, logger, () => nowMs);
    restarted.recoverClaims();

    expect((await restarted.claimNext(MAIN))?.id).toBe(id);
    restarted.markDeliveryUnknown(claimed!, 'unknown');
    expect(restarted.retryDeliveryUnknown(id)).toBe(true);
    expect((await restarted.claimNext(MAIN))?.id).toBe(id);
  });

  test('inspects pending emergency messages and their pause eligibility', async () => {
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

  test('inspect returns normalized read-only lane state and next candidate', () => {
    const urgentId = scheduler.urgent.appendMessage('urgent');

    const inspection = scheduler.inspect();

    expect(inspection.nextCandidate).toMatchObject({
      id: urgentId,
      backend: 'urgent',
    });
    expect(inspection.urgent[0]).toMatchObject({ id: urgentId, blockedBy: [] });
    expect(inspection.emergency).toEqual([]);
    expect(scheduler.urgent.list()).toHaveLength(1);
  });

  test('holds uncertain delivery until explicit administrative retry', async () => {
    const id = scheduler.urgent.appendMessage('uncertain');
    const claimed = await scheduler.claimNext(MAIN);
    scheduler.markDeliveryUnknown(claimed!, 'connection lost after write');

    expect(await scheduler.claimNext(MAIN)).toBeNull();
    expect(scheduler.retryDeliveryUnknown(id)).toBe(true);
    expect((await scheduler.claimNext(MAIN))?.message).toBe('uncertain');
  });

  test('tells a command given up without reaching the chat', async () => {
    const lost = scheduler.emergency.appendMessage('вугор');
    scheduler.markUnconfirmed(
      (await scheduler.claimNext(MAIN))!,
      'no USERSTATE',
    );
    nowMs += 2_000;
    const delivered = scheduler.emergency.appendMessage('64');
    scheduler.markSent((await scheduler.claimNext(MAIN))!);
    const waiting = scheduler.emergency.appendMessage('7');

    expect(scheduler.isUndelivered(lost)).toBe(true);
    expect(scheduler.isUndelivered(delivered)).toBe(false);
    expect(scheduler.isUndelivered(waiting)).toBe(false);
  });

  test('does not release a claim after its status changed', async () => {
    const id = scheduler.urgent.appendMessage('uncertain');
    const claimed = await scheduler.claimNext(MAIN);
    scheduler.markDeliveryUnknown(claimed!, 'write outcome unknown');

    scheduler.releaseClaim(claimed!, 'late connection event');

    expect(scheduler.retryDeliveryUnknown(id)).toBe(true);
    const retried = await scheduler.claimNext(MAIN);
    expect(retried?.attemptCount).toBe(1);
  });

  test('releases a pre-transmission claim without consuming an attempt', async () => {
    scheduler.urgent.appendMessage('not written');
    const first = await scheduler.claimNext(MAIN);
    expect(first?.attemptCount).toBe(1);
    scheduler.releaseClaim(first!, 'connection changed before transmission');

    const second = await scheduler.claimNext(MAIN);
    expect(second?.message).toBe('not written');
    expect(second?.attemptCount).toBe(1);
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
    registerMain(first);
    const second = createDrizzleDatabase(
      new Database(filename, { create: true, strict: true }),
    );
    try {
      const producer = new MessageScheduler(first, logger, () => nowMs);
      const competing = new MessageScheduler(second, logger, () => nowMs);
      producer.urgent.appendMessage('only once');

      const claims = await Promise.all([
        producer.claimNext(MAIN),
        competing.claimNext(MAIN),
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
    const claimed = await scheduler.claimNext(MAIN);
    scheduler.markSent(claimed!);

    expect(scheduler.processSentOutcomes()).toBe(1);
    expect(scheduler.processSentOutcomes()).toBe(0);
    expect(delivered).toEqual(['confirmed']);
  });
});
