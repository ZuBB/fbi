import { and, asc, eq, isNull, lte, max, min, or } from 'drizzle-orm';

import type { AppDatabase } from '../../../infra/db/client.js';
import { outgoingMessages } from '../../../infra/db/schema.js';
import type {
  OrdinalPriority, PersistentBackend, PersistentMessageRow, SchedulerMessageInput,
} from '../scheduler.types.js';
import { OUTGOING_ID_PREFIX, resolveMessage, toIso } from '../scheduler.utils.js';

export abstract class PersistentQueue {
  constructor(
    protected readonly db: AppDatabase,
    readonly backend: PersistentBackend,
    private readonly changed: () => void,
  ) {}

  protected enqueue(input: SchedulerMessageInput, priority: OrdinalPriority, position: 'head' | 'tail'): string {
    const message = resolveMessage(input);
    const queuePosition = this.nextPosition(position);
    const status = message.skipCommandSending ? 'skipped' : 'pending';
    const result = this.db.insert(outgoingMessages).values({
      channel: message.channel,
      message: message.message,
      skip_command_sending: message.skipCommandSending ? 1 : 0,
      backend: this.backend,
      priority,
      queue_position: queuePosition,
      origin_occurrence_id: message.originOccurrenceId ?? null,
      origin_series_id: message.originSeriesId ?? null,
      status,
    }).returning({ id: outgoingMessages.id }).get();
    if (!result) throw new Error('Failed to persist outgoing scheduler message.');
    this.changed();
    return `${OUTGOING_ID_PREFIX}${result.id}`;
  }

  list(): PersistentMessageRow[] {
    const query = this.db.select().from(outgoingMessages).where(and(
      eq(outgoingMessages.backend, this.backend),
      eq(outgoingMessages.status, 'pending'),
    ));
    return this.backend === 'urgent'
      ? query.orderBy(asc(outgoingMessages.queue_position)).all()
      : query.orderBy(asc(outgoingMessages.priority), asc(outgoingMessages.queue_position)).all();
  }

  findCandidate(now: number): PersistentMessageRow | null {
    const query = this.db.select().from(outgoingMessages).where(and(
      eq(outgoingMessages.backend, this.backend),
      eq(outgoingMessages.status, 'pending'),
      or(isNull(outgoingMessages.next_attempt_at), lte(outgoingMessages.next_attempt_at, toIso(now))),
    ));
    const row = this.backend === 'urgent'
      ? query.orderBy(asc(outgoingMessages.queue_position)).limit(1).get()
      : query.orderBy(asc(outgoingMessages.priority), asc(outgoingMessages.queue_position)).limit(1).get();
    return row ?? null;
  }

  private nextPosition(position: 'head' | 'tail'): number {
    const row = this.db.select({
      min_position: min(outgoingMessages.queue_position),
      max_position: max(outgoingMessages.queue_position),
    }).from(outgoingMessages).where(and(
      eq(outgoingMessages.backend, this.backend),
      eq(outgoingMessages.status, 'pending'),
    )).get();
    return position === 'head' ? (row?.min_position ?? 0) - 1 : (row?.max_position ?? 0) + 1;
  }
}
