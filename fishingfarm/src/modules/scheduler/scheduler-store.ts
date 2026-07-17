import type { AppDatabase } from '../../infra/db/client.js';
import type { LoggerInstance } from '../../shared/index.js';
import type { UrgentQueue } from './queues/urgent-queue.js';
import type { TimedQueue } from './queues/timed-queue.js';
import type {
  ClaimedSchedulerMessage, PersistentMessageRow, TimedDefinition,
} from './scheduler.types.js';
import {
  DUPLICATE_INTERVAL_MS, OUTGOING_ID_PREFIX, parseOutgoingId, toIso,
} from './scheduler.utils.js';

export class SchedulerStore {
  constructor(
    private readonly db: AppDatabase,
    private readonly timed: TimedQueue,
    private readonly urgent: UrgentQueue,
    private readonly logger: LoggerInstance,
    private readonly nowMs: () => number,
    private readonly changed: () => void,
  ) {}

  recoverClaims(): void {
    this.db.$client.run(`
      UPDATE outgoing_messages SET status = 'pending', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'sending'
    `);
  }

  claimPersistent(row: PersistentMessageRow | null): ClaimedSchedulerMessage | null {
    if (!row) return null;
    const result = this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'sending', attempt_count = attempt_count + 1,
        last_attempt_at = ?2, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'pending'
    `).run(row.id, toIso(this.nowMs()));
    if (result.changes === 0) return null;
    this.recordAttempt();
    return { id: `${OUTGOING_ID_PREFIX}${row.id}`, channel: row.channel, message: row.message,
      skipCommandSending: row.skip_command_sending === 1, source: row.backend,
      attemptCount: row.attempt_count + 1, originOccurrenceId: row.origin_occurrence_id ?? undefined,
      originSeriesId: row.origin_series_id ?? undefined };
  }

  claimTimed(definition: TimedDefinition): ClaimedSchedulerMessage {
    this.recordAttempt();
    const occurrenceId = this.timed.occurrenceId(definition);
    return { id: occurrenceId, channel: definition.message.channel, message: definition.message.message,
      skipCommandSending: definition.message.skipCommandSending, source: 'timed', attemptCount: 1,
      originOccurrenceId: occurrenceId, originSeriesId: definition.id };
  }

  recordSkippedTimed(definition: TimedDefinition): void {
    this.db.$client.query<unknown, [string, string, string, string]>(`
      INSERT INTO outgoing_messages (
        channel, message, skip_command_sending, backend, priority, queue_position,
        origin_occurrence_id, origin_series_id, status
      ) VALUES (?1, ?2, 1, 'ordinal', 5, 0, ?3, ?4, 'skipped')
    `).run(definition.message.channel, definition.message.message,
      this.timed.occurrenceId(definition), definition.id);
    this.timed.advance(definition);
  }

  isConsecutiveDuplicate(message: string): boolean {
    const last = this.db.$client.query<{ message: string; sent_at: string }, []>(`
      SELECT message, sent_at FROM outgoing_messages WHERE status = 'sent'
      ORDER BY sent_at DESC, id DESC LIMIT 1
    `).get();
    if (last?.message !== message) return false;
    const sentAtMs = Date.parse(last.sent_at);
    return Number.isFinite(sentAtMs) && this.nowMs() - sentAtMs < DUPLICATE_INTERVAL_MS;
  }

  rejectClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.rejectPersistent(rowId, reason);
    else {
      const definition = this.timed.findForMessage(message.id, message.originSeriesId);
      if (definition) this.timed.advance(definition);
    }
    this.logger.warn('Rejected outgoing scheduler message', { id: message.id, reason });
  }

  markSent(message: ClaimedSchedulerMessage): void {
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.markPersistentSent(rowId);
    else this.markTimedSent(message);
    this.changed();
  }

  markFailed(message: ClaimedSchedulerMessage, error: string): void {
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.failPersistent(rowId, message.attemptCount, error);
    else this.failTimed(message);
    this.changed();
  }

  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.unknownPersistent(rowId, error);
    else this.unknownTimed(message, error);
    this.logger.warn('Outgoing message delivery is unknown', { id: message.id, error });
    this.changed();
  }

  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'pending', attempt_count = MAX(0, attempt_count - 1),
        last_error = ?2, next_attempt_at = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'sending'
    `).run(rowId, reason);
    this.changed();
  }

  retryDeliveryUnknown(id: string): boolean {
    const rowId = parseOutgoingId(id);
    if (!rowId) return false;
    const result = this.db.$client.query<unknown, [number]>(`
      UPDATE outgoing_messages SET status = 'pending', attempt_count = 0,
        next_attempt_at = NULL, last_error = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'delivery_unknown'
    `).run(rowId);
    if (result.changes > 0) this.changed();
    return result.changes > 0;
  }

  removePersistent(id: string): 'removed' | 'conflict' | null {
    const rowId = parseOutgoingId(id);
    if (!rowId) return null;
    const result = this.db.$client.query<unknown, [number]>(`
      UPDATE outgoing_messages SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'pending'
    `).run(rowId);
    this.changed();
    return result.changes > 0 ? 'removed' : 'conflict';
  }

  getState(key: string): string | null {
    return this.db.$client.query<{ value: string }, [string]>(`
      SELECT value FROM message_scheduler_state WHERE key = ?1
    `).get(key)?.value ?? null;
  }

  setState(key: string, value: string): void {
    this.db.$client.query<unknown, [string, string]>(`
      INSERT INTO message_scheduler_state (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `).run(key, value);
  }

  deleteState(key: string): void {
    this.db.$client.query<unknown, [string]>('DELETE FROM message_scheduler_state WHERE key = ?1').run(key);
  }

  private recordAttempt(): void { this.setState('last_attempt_at', toIso(this.nowMs())); }
  private rejectPersistent(id: number, reason: string): void {
    this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'rejected', rejection_reason = ?2,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?1
    `).run(id, reason);
  }
  private markPersistentSent(id: number): void {
    this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'sent', sent_at = ?2,
        last_error = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?1
    `).run(id, toIso(this.nowMs()));
  }
  private markTimedSent(message: ClaimedSchedulerMessage): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    if (definition) this.timed.advance(definition);
    this.insertTimedOutcome(message, 'sent', null);
  }
  private failPersistent(id: number, attempts: number, error: string): void {
    if (attempts >= 3) this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'failed', last_error = ?2,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?1
    `).run(id, error);
    else this.db.$client.query<unknown, [number, string, string]>(`
      UPDATE outgoing_messages SET status = 'pending', last_error = ?2,
        next_attempt_at = ?3, updated_at = CURRENT_TIMESTAMP WHERE id = ?1
    `).run(id, error, toIso(this.nowMs() + (attempts === 1 ? 1_000 : 2_000)));
  }
  private failTimed(message: ClaimedSchedulerMessage): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    if (!definition) return;
    const retryId = this.urgent.appendMessage({ ...definition.message,
      originOccurrenceId: message.originOccurrenceId, originSeriesId: message.originSeriesId });
    const rowId = parseOutgoingId(retryId);
    if (rowId) this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET attempt_count = 1, next_attempt_at = ?2 WHERE id = ?1
    `).run(rowId, toIso(this.nowMs() + 1_000));
    this.timed.advance(definition);
  }
  private unknownPersistent(id: number, error: string): void {
    this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages SET status = 'delivery_unknown', last_error = ?2,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?1 AND status = 'sending'
    `).run(id, error);
  }
  private unknownTimed(message: ClaimedSchedulerMessage, error: string): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    this.insertTimedOutcome(message, 'delivery_unknown', error);
    if (definition) this.timed.advance(definition);
  }
  private insertTimedOutcome(message: ClaimedSchedulerMessage, status: string, error: string | null): void {
    const now = toIso(this.nowMs());
    this.db.$client.query<unknown, [string, string, string | null, string | null, string, string, string | null]>(`
      INSERT INTO outgoing_messages (channel, message, skip_command_sending, backend, priority,
        queue_position, origin_occurrence_id, origin_series_id, status, attempt_count,
        last_attempt_at, sent_at, last_error)
      VALUES (?1, ?2, 0, 'ordinal', 5, 0, ?3, ?4, ?5, 1, ?6,
        CASE WHEN ?5 = 'sent' THEN ?6 ELSE NULL END, ?7)
    `).run(message.channel, message.message, message.originOccurrenceId ?? null,
      message.originSeriesId ?? null, status, now, error);
  }
}
