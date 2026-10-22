import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { outgoingCommands } from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { FILLER_COMMANDS } from '../../../shared/protocol/commands/filler.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../message-scheduler.js';

const T0 = Date.parse('2026-10-19T10:00:00.000Z');

describe('dispatcher outbox rows', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let clock: number;
  let scheduler: MessageScheduler;

  const queue = (
    message: string,
    executionId: string,
    expiresInMs = 30_000,
  ): string =>
    scheduler.urgent.appendMessage({
      message,
      playerId: '@gazdazubb',
      executionId,
      expiresAt: new Date(clock + expiresInMs),
    });

  beforeEach(() => {
    db = createInMemoryDatabase();
    clock = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => clock);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('expire instead of being sent late', async () => {
    queue('виплисти', 'e1', 5_000);
    clock += 6_000;

    expect(await scheduler.claimNext('@gazdazubb')).toBeNull();
    expect(
      db
        .select({ status: outgoingCommands.status })
        .from(outgoingCommands)
        .all(),
    ).toEqual([{ status: 'expired' }]);
  });

  test('send a filler first instead of being rejected as a duplicate', async () => {
    queue('виплисти', 'e1');
    scheduler.markSent((await scheduler.claimNext('@gazdazubb'))!);
    clock += 2_000;
    queue('виплисти', 'e2');

    const filler = (await scheduler.claimNext('@gazdazubb'))!;
    scheduler.markSent(filler);
    clock += 1_000;
    const command = (await scheduler.claimNext('@gazdazubb'))!;

    expect(FILLER_COMMANDS).toContain(filler.message as never);
    expect(command).toMatchObject({ message: 'виплисти', executionId: 'e2' });
  });

  test('become delivery-unknown after a crash mid-send', async () => {
    queue('виплисти', 'e1');
    scheduler.urgent.appendMessage('бафивсе');
    await scheduler.claimNext('@gazdazubb');
    await scheduler.claimNext('@gazdazubb');

    scheduler.recoverClaims();

    expect(
      db
        .select({
          message: outgoingCommands.message,
          status: outgoingCommands.status,
        })
        .from(outgoingCommands)
        .all(),
    ).toEqual([
      { message: 'виплисти', status: 'delivery_unknown' },
      { message: 'бафивсе', status: 'pending' },
    ]);
  });
});
