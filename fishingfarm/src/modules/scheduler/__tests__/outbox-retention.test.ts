import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { asc } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';

import type { AppDatabase } from '../../../infra/db/index.js';
import {
  commandExecutions,
  deliveryAttempts,
  outgoingCommands,
  type OutgoingCommandStatus,
} from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { MILLISECONDS_PER_DAY } from '../../../shared/constants/time.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import {
  createOutboxRetentionService,
  pruneOutboxHistoryChunk,
} from '../outbox-retention.js';

type OutboxRow = {
  message: string;
  createdAt: string;
  status?: OutgoingCommandStatus;
  botProcessedAt?: string | null;
};

const PLAYER = '@gazdazubb';
const CUTOFF = new Date('2026-10-23T12:00:00.000Z');
// SQLite's CURRENT_TIMESTAMP form, which every outbox row is written with.
const OLD = '2026-10-23 11:59:59';
const RECENT = '2026-10-23 12:00:00';
const PROCESSED_AT = '2026-10-23T11:00:00.000Z';

const toSqliteTimestamp = (date: Date): string =>
  date.toISOString().replace('T', ' ').slice(0, 19);

describe('outbox retention', () => {
  let db: AppDatabase;

  const addOutbox = (row: OutboxRow): number => {
    const { id } = db
      .insert(outgoingCommands)
      .values({
        channel: 'homkasfishingbot',
        message: row.message,
        player_id: PLAYER,
        status: row.status ?? 'sent',
        created_at: row.createdAt,
        bot_processed_at:
          row.botProcessedAt === undefined ? PROCESSED_AT : row.botProcessedAt,
      })
      .returning({ id: outgoingCommands.id })
      .get();

    db.insert(deliveryAttempts)
      .values([
        { outgoing_command_id: id, attempt_number: 1, outcome: 'claimed' },
        { outgoing_command_id: id, attempt_number: 1, outcome: 'sent' },
      ])
      .run();

    return id;
  };
  const addExecution = (options: {
    id: string;
    outgoingId: number;
    createdAt: string;
    status: 'pending' | 'settled';
  }): void => {
    db.insert(commandExecutions)
      .values({
        id: options.id,
        player_id: PLAYER,
        command_id: 'sail',
        request: '{"command":"sail"}',
        outgoing_id: options.outgoingId,
        status: options.status,
        timeout_ms: 30_000,
        created_at: options.createdAt,
      })
      .run();
  };
  const outboxMessages = (): string[] =>
    db
      .select({ message: outgoingCommands.message })
      .from(outgoingCommands)
      .orderBy(asc(outgoingCommands.id))
      .all()
      .map((row): string => row.message);
  const attemptedIds = (): number[] => [
    ...new Set(
      db
        .select({ id: deliveryAttempts.outgoing_command_id })
        .from(deliveryAttempts)
        .all()
        .map((row): number => row.id),
    ),
  ];
  const executionIds = (): string[] =>
    db
      .select({ id: commandExecutions.id })
      .from(commandExecutions)
      .orderBy(asc(commandExecutions.id))
      .all()
      .map((row): string => row.id);

  beforeEach(() => {
    db = createInMemoryDatabase();
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('removes finished rows older than the cutoff with their attempts', () => {
    const statuses: OutgoingCommandStatus[] = [
      'sent',
      'failed',
      'delivery_unknown',
      'skipped',
      'rejected',
      'cancelled',
      'expired',
    ];
    for (const status of statuses) {
      addOutbox({ message: `old ${status}`, createdAt: OLD, status });
    }
    const recent = addOutbox({ message: 'recent sent', createdAt: RECENT });

    expect(pruneOutboxHistoryChunk(db, CUTOFF)).toEqual({
      outbox: statuses.length,
      attempts: statuses.length * 2,
      executions: 0,
    });
    expect(outboxMessages()).toEqual(['recent sent']);
    expect(attemptedIds()).toEqual([recent]);
  });

  test('keeps old rows that are still in flight or unprocessed', () => {
    addOutbox({ message: 'pending', createdAt: OLD, status: 'pending' });
    addOutbox({ message: 'sending', createdAt: OLD, status: 'sending' });
    addOutbox({
      message: 'redelivering',
      createdAt: OLD,
      status: 'redelivering',
    });
    addOutbox({ message: 'unprocessed', createdAt: OLD, botProcessedAt: null });

    expect(pruneOutboxHistoryChunk(db, CUTOFF).outbox).toBe(0);
    expect(outboxMessages()).toEqual([
      'pending',
      'sending',
      'redelivering',
      'unprocessed',
    ]);
  });

  test('keeps pending executions and the outbox rows they read', () => {
    const awaited = addOutbox({ message: 'awaited', createdAt: OLD });
    const settled = addOutbox({ message: 'settled', createdAt: OLD });
    const recent = addOutbox({ message: 'recent', createdAt: RECENT });
    addExecution({
      id: 'e-pending',
      outgoingId: awaited,
      createdAt: '2026-10-20T10:00:00.000Z',
      status: 'pending',
    });
    addExecution({
      id: 'e-settled-old',
      outgoingId: settled,
      createdAt: '2026-10-23T11:59:59.999Z',
      status: 'settled',
    });
    addExecution({
      id: 'e-settled-recent',
      outgoingId: recent,
      createdAt: '2026-10-23T12:00:00.000Z',
      status: 'settled',
    });

    expect(pruneOutboxHistoryChunk(db, CUTOFF)).toEqual({
      outbox: 1,
      attempts: 2,
      executions: 1,
    });
    expect(outboxMessages()).toEqual(['awaited', 'recent']);
    expect(attemptedIds()).toEqual([awaited, recent]);
    expect(executionIds()).toEqual(['e-pending', 'e-settled-recent']);
  });

  test('never removes an ISO-dated row before its time', () => {
    // An ISO value sorts after the CURRENT_TIMESTAMP form of the same day.
    addOutbox({ message: 'iso same day', createdAt: '2026-10-23T11:00:00Z' });
    addOutbox({ message: 'iso day before', createdAt: '2026-10-22T23:59:59Z' });

    pruneOutboxHistoryChunk(db, CUTOFF);

    expect(outboxMessages()).toEqual(['iso same day']);
  });

  test('removes at most one chunk per call', () => {
    for (const index of [1, 2, 3, 4, 5]) {
      addOutbox({ message: `old ${index}`, createdAt: OLD });
    }

    const removed = [1, 2, 3, 4].map(
      (): number => pruneOutboxHistoryChunk(db, CUTOFF, 2).outbox,
    );

    expect(removed).toEqual([2, 2, 1, 0]);
    expect(outboxMessages()).toEqual([]);
  });

  test('finds old outbox rows through the status and age index', () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    const recorded = drizzle({
      client: db.$client,
      logger: {
        logQuery: (sql, params): void => {
          queries.push({ sql, params });
        },
      },
    });

    pruneOutboxHistoryChunk(recorded, CUTOFF);

    const select = queries.find(({ sql }): boolean =>
      sql.startsWith('select "id" from "outgoing_commands"'),
    );
    const plan = db.$client
      .query<{ detail: string }, never[]>(`EXPLAIN QUERY PLAN ${select!.sql}`)
      .all(...(select!.params as never[]))
      .map((row): string => row.detail);

    expect(plan[0]).toBe(
      'SEARCH outgoing_commands USING INDEX outgoing_commands_status_created_at_idx (status=? AND created_at<?)',
    );
  });

  test('prunes a week of history when the service starts', async () => {
    const now = Date.now();
    const weekAgo = new Date(now - 7 * MILLISECONDS_PER_DAY);
    const old = addOutbox({
      message: 'eight days old',
      createdAt: toSqliteTimestamp(new Date(now - 8 * MILLISECONDS_PER_DAY)),
    });
    addOutbox({
      message: 'six days old',
      createdAt: toSqliteTimestamp(new Date(now - 6 * MILLISECONDS_PER_DAY)),
    });
    addExecution({
      id: 'e-old',
      outgoingId: old,
      createdAt: new Date(weekAgo.getTime() - 60_000).toISOString(),
      status: 'settled',
    });
    const service = createOutboxRetentionService({
      db,
      logger: createNoopLogger(),
    });

    await service.start();
    await service.stop();

    expect(outboxMessages()).toEqual(['six days old']);
    expect(executionIds()).toEqual([]);
  });
});
