import {
  and,
  eq,
  inArray,
  isNotNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/client.js';
import {
  commandExecutions,
  deliveryAttempts,
  outgoingCommands,
  type OutgoingCommandStatus,
} from '../../infra/db/schema.js';
import { MILLISECONDS_PER_DAY } from '../../shared/constants/time.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';

export type OutboxPruneResult = {
  outbox: number;
  attempts: number;
  executions: number;
};

type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

const RETENTION_DAYS = 7;
const PRUNE_INTERVAL_MS = 3_600_000;
// Rows per write transaction. The twitch runtime writes the outbox too, so it
// never waits behind more than one short chunk.
export const PRUNE_CHUNK_SIZE = 2_000;
// Lets the twitch runtime and this event loop run between chunks.
const CHUNK_PAUSE_MS = 50;
const IMMEDIATE_VALUE = 'immediate';
const PENDING_VALUE = 'pending';
const SETTLED_VALUE = 'settled';
const SENT_VALUE = 'sent';
// Nothing acts on these any more. `pending`, `sending` and `redelivering`
// rows are in flight, and a status missing here is never pruned.
// `delivery_unknown` only waits for a manual requeue, pointless after a week.
const FINISHED_STATUSES: OutgoingCommandStatus[] = [
  SENT_VALUE,
  'failed',
  'delivery_unknown',
  'skipped',
  'rejected',
  'cancelled',
  'expired',
];

const finishedOutboxBefore = (
  tx: DbTransaction,
  cutoff: Date,
): SQL | undefined =>
  and(
    // `created_at` is SQLite's CURRENT_TIMESTAMP (`YYYY-MM-DD HH:MM:SS`, UTC),
    // so the cutoff is compared in that form. An ISO value sorts after it on
    // the same day: such a row is kept up to a day longer, never removed early.
    lt(outgoingCommands.created_at, sql`datetime(${cutoff.toISOString()})`),
    inArray(outgoingCommands.status, FINISHED_STATUSES),
    // The bot has not run its sent listeners for this row yet.
    or(
      ne(outgoingCommands.status, SENT_VALUE),
      isNotNull(outgoingCommands.bot_processed_at),
    ),
    // A pending execution still reads its outbox row.
    notInArray(
      outgoingCommands.id,
      tx
        .select({ id: commandExecutions.outgoing_id })
        .from(commandExecutions)
        .where(eq(commandExecutions.status, PENDING_VALUE)),
    ),
  );

// Delivery attempts are the outbox row's history and go with it.
const pruneOutboxChunk = (
  tx: DbTransaction,
  cutoff: Date,
  chunkSize: number,
): Pick<OutboxPruneResult, 'outbox' | 'attempts'> => {
  const ids = tx
    .select({ id: outgoingCommands.id })
    .from(outgoingCommands)
    .where(finishedOutboxBefore(tx, cutoff))
    .limit(chunkSize)
    .all()
    .map((row): number => row.id);

  if (ids.length === 0) {
    return { outbox: 0, attempts: 0 };
  }

  const attempts = tx
    .delete(deliveryAttempts)
    .where(inArray(deliveryAttempts.outgoing_command_id, ids))
    .run().changes;
  const outbox = tx
    .delete(outgoingCommands)
    .where(inArray(outgoingCommands.id, ids))
    .run().changes;

  return { outbox, attempts };
};

// Only a pending execution is read again; drill runs keep their own state.
const pruneExecutionsChunk = (
  tx: DbTransaction,
  cutoff: Date,
  chunkSize: number,
): number => {
  const ids = tx
    .select({ id: commandExecutions.id })
    .from(commandExecutions)
    .where(
      and(
        eq(commandExecutions.status, SETTLED_VALUE),
        lt(commandExecutions.created_at, cutoff.toISOString()),
      ),
    )
    .limit(chunkSize)
    .all()
    .map((row): string => row.id);

  if (ids.length === 0) {
    return 0;
  }

  return tx
    .delete(commandExecutions)
    .where(inArray(commandExecutions.id, ids))
    .run().changes;
};

// One short write transaction of each kind of history older than the cutoff.
export const pruneOutboxHistoryChunk = (
  db: AppDatabase,
  cutoff: Date,
  chunkSize = PRUNE_CHUNK_SIZE,
): OutboxPruneResult =>
  db.transaction(
    (tx): OutboxPruneResult => ({
      executions: pruneExecutionsChunk(tx, cutoff, chunkSize),
      ...pruneOutboxChunk(tx, cutoff, chunkSize),
    }),
    { behavior: IMMEDIATE_VALUE },
  );

// Chunk after chunk, pausing in between, until a chunk is not full.
const pruneOutboxHistory = async (
  db: AppDatabase,
  cutoff: Date,
  stopped: () => boolean,
): Promise<OutboxPruneResult> => {
  let total: OutboxPruneResult = { outbox: 0, attempts: 0, executions: 0 };

  while (!stopped()) {
    const removed = pruneOutboxHistoryChunk(db, cutoff);

    total = {
      outbox: total.outbox + removed.outbox,
      attempts: total.attempts + removed.attempts,
      executions: total.executions + removed.executions,
    };

    if (
      removed.outbox < PRUNE_CHUNK_SIZE &&
      removed.executions < PRUNE_CHUNK_SIZE
    ) {
      break;
    }

    await Bun.sleep(CHUNK_PAUSE_MS);
  }

  return total;
};

// The outbox, its delivery attempts and settled command executions are only
// history after a week. Nothing reads them back except while a command is in
// flight.
export const createOutboxRetentionService = (options: {
  db: AppDatabase;
  logger: Logger;
}): ServiceLifecycle => {
  let timer: ReturnType<typeof setInterval> | null = null;
  let running: Promise<void> | null = null;
  let stopped = false;
  const pruneAll = async (): Promise<void> => {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * MILLISECONDS_PER_DAY);
    const total = await pruneOutboxHistory(
      options.db,
      cutoff,
      (): boolean => stopped,
    );

    if (total.outbox > 0 || total.executions > 0) {
      options.logger.info('Pruned old outbox history', total);
    }
  };
  const prune = (): void => {
    if (running) {
      return;
    }

    running = pruneAll()
      .catch((error: unknown): void =>
        options.logger.error('Outbox retention failed', { error }),
      )
      .finally((): void => {
        running = null;
      });
  };

  return {
    async start(): Promise<void> {
      stopped = false;
      prune();
      timer = setInterval(prune, PRUNE_INTERVAL_MS);
    },
    async stop(): Promise<void> {
      stopped = true;

      if (timer) {
        clearInterval(timer);
      }

      timer = null;
      await running;
    },
  };
};
