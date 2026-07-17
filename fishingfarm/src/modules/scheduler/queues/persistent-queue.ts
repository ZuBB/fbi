import type { AppDatabase } from '../../../infra/db/client.js';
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
    const result = this.db.$client.query<{ id: number }, [string, string, number, string, number, number, string | null, string | null]>(`
      INSERT INTO outgoing_messages (
        channel, message, skip_command_sending, backend, priority, queue_position,
        origin_occurrence_id, origin_series_id, status
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '${status}') RETURNING id
    `).get(message.channel, message.message, message.skipCommandSending ? 1 : 0, this.backend,
      priority, queuePosition, message.originOccurrenceId ?? null, message.originSeriesId ?? null);
    if (!result) throw new Error('Failed to persist outgoing scheduler message.');
    this.changed();
    return `${OUTGOING_ID_PREFIX}${result.id}`;
  }

  list(): PersistentMessageRow[] {
    return this.db.$client.query<PersistentMessageRow, [string]>(`
      SELECT * FROM outgoing_messages WHERE backend = ?1 AND status = 'pending'
      ORDER BY ${this.ordering}
    `).all(this.backend);
  }

  findCandidate(now: number): PersistentMessageRow | null {
    return this.db.$client.query<PersistentMessageRow, [string, string]>(`
      SELECT * FROM outgoing_messages
      WHERE backend = ?1 AND status = 'pending'
        AND (next_attempt_at IS NULL OR next_attempt_at <= ?2)
      ORDER BY ${this.ordering} LIMIT 1
    `).get(this.backend, toIso(now)) ?? null;
  }

  private get ordering(): string {
    return this.backend === 'urgent' ? 'queue_position ASC' : 'priority ASC, queue_position ASC';
  }

  private nextPosition(position: 'head' | 'tail'): number {
    const row = this.db.$client.query<{
      min_position: number | null; max_position: number | null;
    }, [string]>(`
      SELECT min(queue_position) AS min_position, max(queue_position) AS max_position
      FROM outgoing_messages WHERE backend = ?1 AND status = 'pending'
    `).get(this.backend);
    return position === 'head' ? (row?.min_position ?? 0) - 1 : (row?.max_position ?? 0) + 1;
  }
}
