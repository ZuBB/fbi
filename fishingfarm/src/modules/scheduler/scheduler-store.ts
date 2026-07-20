import { and, desc, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/client.js';
import { messageSchedulerState, outgoingMessages } from '../../infra/db/schema.js';
import type { Logger } from '../../shared/index.js';
import type { UrgentQueue } from './queues/urgent-queue.js';
import type { EmergencyQueue } from './queues/emergency-queue.js';
import type { TimedQueue } from './queues/timed-queue.js';
import type {
  ClaimedSchedulerMessage, EmergencyMessageRow, PersistentMessageRow, TimedDefinition,
} from './scheduler.types.js';
import {
  DUPLICATE_INTERVAL_MS, EMERGENCY_ID_PREFIX, OUTGOING_ID_PREFIX,
  parseEmergencyId, parseOutgoingId, toIso,
} from './scheduler.utils.js';

export class SchedulerStore {
  constructor(
    private readonly db: AppDatabase,
    private readonly timed: TimedQueue,
    private readonly urgent: UrgentQueue,
    private readonly emergency: EmergencyQueue,
    private readonly logger: Logger,
    private readonly nowMs: () => number,
    private readonly changed: () => void,
  ) {}

  recoverClaims(): void {
    this.db.update(outgoingMessages).set({
      status: 'pending',
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(outgoingMessages.status, 'sending')).run();
    this.emergency.recoverClaims();
  }

  claimEmergency(row: EmergencyMessageRow | null): ClaimedSchedulerMessage | null {
    if (!row || !this.emergency.claim(row)) return null;
    this.recordAttempt();
    return {
      id: `${EMERGENCY_ID_PREFIX}${row.id}`,
      channel: row.channel,
      message: row.message,
      skipCommandSending: row.skip_command_sending === 1,
      source: 'emergency',
      attemptCount: row.attempt_count + 1,
    };
  }

  claimPersistent(row: PersistentMessageRow | null): ClaimedSchedulerMessage | null {
    if (!row) return null;
    const result = this.db.update(outgoingMessages).set({
      status: 'sending',
      attempt_count: sql`${outgoingMessages.attempt_count} + 1`,
      last_attempt_at: toIso(this.nowMs()),
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, row.id),
      eq(outgoingMessages.status, 'pending'),
    )).run();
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
    this.db.insert(outgoingMessages).values({
      channel: definition.message.channel,
      message: definition.message.message,
      skip_command_sending: 1,
      backend: 'ordinal',
      priority: 5,
      queue_position: 0,
      origin_occurrence_id: this.timed.occurrenceId(definition),
      origin_series_id: definition.id,
      status: 'skipped',
    }).run();
    this.timed.advance(definition);
  }

  isConsecutiveDuplicate(message: string): boolean {
    const last = this.db.select({
      message: outgoingMessages.message,
      sent_at: outgoingMessages.sent_at,
    }).from(outgoingMessages).where(eq(outgoingMessages.status, 'sent'))
      .orderBy(desc(outgoingMessages.sent_at), desc(outgoingMessages.id)).limit(1).get();
    if (last?.message !== message || last.sent_at === null) return false;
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
    this.logger.warn('Rejected outgoing scheduler message', { event: 'scheduler.message_rejected', messageId: message.id, reason });
  }

  markSent(message: ClaimedSchedulerMessage): void {
    const emergencyId = parseEmergencyId(message.id);
    if (emergencyId) {
      this.emergency.markSent(emergencyId);
      return;
    }
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.markPersistentSent(rowId);
    else this.markTimedSent(message);
    this.changed();
  }

  markFailed(message: ClaimedSchedulerMessage, error: string): void {
    const emergencyId = parseEmergencyId(message.id);
    if (emergencyId) {
      this.emergency.markFailed(emergencyId, message.attemptCount, error);
      return;
    }
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.failPersistent(rowId, message.attemptCount, error);
    else this.failTimed(message);
    this.changed();
  }

  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    const emergencyId = parseEmergencyId(message.id);
    if (emergencyId) {
      this.emergency.markDeliveryUnknown(emergencyId, error);
      this.logger.warn('Outgoing message delivery is unknown', {
        event: 'scheduler.delivery_unknown', messageId: message.id, error,
      });
      return;
    }
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.unknownPersistent(rowId, error);
    else this.unknownTimed(message, error);
    this.logger.warn('Outgoing message delivery is unknown', { event: 'scheduler.delivery_unknown', messageId: message.id, error });
    this.changed();
  }

  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const emergencyId = parseEmergencyId(message.id);
    if (emergencyId) {
      this.emergency.releaseClaim(emergencyId, reason);
      return;
    }
    const rowId = parseOutgoingId(message.id);
    if (rowId) this.db.update(outgoingMessages).set({
      status: 'pending',
      attempt_count: sql`max(0, ${outgoingMessages.attempt_count} - 1)`,
      last_error: reason,
      next_attempt_at: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, rowId),
      eq(outgoingMessages.status, 'sending'),
    )).run();
    this.changed();
  }

  retryDeliveryUnknown(id: string): boolean {
    if (parseEmergencyId(id)) return this.emergency.retryDeliveryUnknown(id);
    const rowId = parseOutgoingId(id);
    if (!rowId) return false;
    const result = this.db.update(outgoingMessages).set({
      status: 'pending', attempt_count: 0, next_attempt_at: null, last_error: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, rowId),
      eq(outgoingMessages.status, 'delivery_unknown'),
    )).run();
    if (result.changes > 0) this.changed();
    return result.changes > 0;
  }

  removePersistent(id: string): 'removed' | 'conflict' | null {
    const emergencyResult = this.emergency.remove(id);
    if (emergencyResult) return emergencyResult;
    const rowId = parseOutgoingId(id);
    if (!rowId) return null;
    const result = this.db.update(outgoingMessages).set({
      status: 'cancelled', updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, rowId), eq(outgoingMessages.status, 'pending'),
    )).run();
    this.changed();
    return result.changes > 0 ? 'removed' : 'conflict';
  }

  getState(key: string): string | null {
    return this.db.select({ value: messageSchedulerState.value }).from(messageSchedulerState)
      .where(eq(messageSchedulerState.key, key)).limit(1).get()?.value ?? null;
  }

  setState(key: string, value: string): void {
    this.db.insert(messageSchedulerState).values({ key, value }).onConflictDoUpdate({
      target: messageSchedulerState.key,
      set: { value: sql`excluded.value`, updated_at: sql`CURRENT_TIMESTAMP` },
    }).run();
  }

  deleteState(key: string): void {
    this.db.delete(messageSchedulerState).where(eq(messageSchedulerState.key, key)).run();
  }

  private recordAttempt(): void { this.setState('last_attempt_at', toIso(this.nowMs())); }
  private rejectPersistent(id: number, reason: string): void {
    this.db.update(outgoingMessages).set({
      status: 'rejected', rejection_reason: reason, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(outgoingMessages.id, id)).run();
  }
  private markPersistentSent(id: number): void {
    this.db.update(outgoingMessages).set({
      status: 'sent', sent_at: toIso(this.nowMs()), last_error: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(outgoingMessages.id, id)).run();
  }
  private markTimedSent(message: ClaimedSchedulerMessage): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    if (definition) this.timed.advance(definition);
    this.insertTimedOutcome(message, 'sent', null);
  }
  private failPersistent(id: number, attempts: number, error: string): void {
    if (attempts >= 3) this.db.update(outgoingMessages).set({
      status: 'failed', last_error: error, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(outgoingMessages.id, id)).run();
    else this.db.update(outgoingMessages).set({
      status: 'pending', last_error: error,
      next_attempt_at: toIso(this.nowMs() + (attempts === 1 ? 1_000 : 2_000)),
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(outgoingMessages.id, id)).run();
  }
  private failTimed(message: ClaimedSchedulerMessage): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    if (!definition) return;
    const retryId = this.urgent.appendMessage({ ...definition.message,
      originOccurrenceId: message.originOccurrenceId, originSeriesId: message.originSeriesId });
    const rowId = parseOutgoingId(retryId);
    if (rowId) this.db.update(outgoingMessages).set({
      attempt_count: 1, next_attempt_at: toIso(this.nowMs() + 1_000),
    }).where(eq(outgoingMessages.id, rowId)).run();
    this.timed.advance(definition);
  }
  private unknownPersistent(id: number, error: string): void {
    this.db.update(outgoingMessages).set({
      status: 'delivery_unknown', last_error: error, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, id), eq(outgoingMessages.status, 'sending'),
    )).run();
  }
  private unknownTimed(message: ClaimedSchedulerMessage, error: string): void {
    const definition = this.timed.findForMessage(message.id, message.originSeriesId);
    this.insertTimedOutcome(message, 'delivery_unknown', error);
    if (definition) this.timed.advance(definition);
  }
  private insertTimedOutcome(message: ClaimedSchedulerMessage,
    status: 'sent' | 'delivery_unknown', error: string | null): void {
    const now = toIso(this.nowMs());
    this.db.insert(outgoingMessages).values({
      channel: message.channel,
      message: message.message,
      skip_command_sending: 0,
      backend: 'ordinal',
      priority: 5,
      queue_position: 0,
      origin_occurrence_id: message.originOccurrenceId ?? null,
      origin_series_id: message.originSeriesId ?? null,
      status,
      attempt_count: 1,
      last_attempt_at: now,
      sent_at: status === 'sent' ? now : null,
      last_error: error,
    }).run();
  }
}
