import { and, asc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import type { AppDatabase } from '../../../infra/db/client.js';
import { emergencyOutgoingMessages } from '../../../infra/db/schema.js';
import type {
  EmergencyMessageRow, SchedulerMessageInput,
} from '../scheduler.types.js';
import { EMERGENCY_ID_PREFIX, parseEmergencyId, resolveMessage, toIso } from '../scheduler.utils.js';

export class EmergencyQueue {
  constructor(
    private readonly db: AppDatabase,
    private readonly nowMs: () => number,
    private readonly changed: () => void,
  ) {}

  appendMessage(input: SchedulerMessageInput): string {
    const message = resolveMessage(input);
    const result = this.db.insert(emergencyOutgoingMessages).values({
      channel: message.channel,
      message: message.message,
      skip_command_sending: message.skipCommandSending ? 1 : 0,
      status: message.skipCommandSending ? 'skipped' : 'pending',
    }).returning({ id: emergencyOutgoingMessages.id }).get();
    if (!result) throw new Error('Failed to persist emergency scheduler message.');
    this.changed();
    return `${EMERGENCY_ID_PREFIX}${result.id}`;
  }

  list(): EmergencyMessageRow[] {
    return this.db.select().from(emergencyOutgoingMessages).where(
      eq(emergencyOutgoingMessages.status, 'pending'),
    ).orderBy(asc(emergencyOutgoingMessages.id)).all();
  }

  findCandidate(now: number): EmergencyMessageRow | null {
    return this.db.select().from(emergencyOutgoingMessages).where(and(
      eq(emergencyOutgoingMessages.status, 'pending'),
      orNullOrDue(now),
    )).orderBy(asc(emergencyOutgoingMessages.id)).limit(1).get() ?? null;
  }

  claim(row: EmergencyMessageRow): boolean {
    return this.db.update(emergencyOutgoingMessages).set({
      status: 'sending',
      attempt_count: sql`${emergencyOutgoingMessages.attempt_count} + 1`,
      last_attempt_at: toIso(this.nowMs()),
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(emergencyOutgoingMessages.id, row.id),
      eq(emergencyOutgoingMessages.status, 'pending'),
    )).run().changes > 0;
  }

  recoverClaims(): void {
    this.db.update(emergencyOutgoingMessages).set({
      status: 'pending', updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(emergencyOutgoingMessages.status, 'sending')).run();
  }

  markSent(id: number): void {
    const now = toIso(this.nowMs());
    this.db.update(emergencyOutgoingMessages).set({
      status: 'sent', sent_at: now, last_error: null, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(emergencyOutgoingMessages.id, id)).run();
    this.changed();
  }

  markFailed(id: number, attempts: number, error: string): void {
    const terminal = attempts >= 3;
    this.db.update(emergencyOutgoingMessages).set({
      status: terminal ? 'failed' : 'pending',
      last_error: error,
      next_attempt_at: terminal ? null : toIso(this.nowMs() + (attempts === 1 ? 1_000 : 2_000)),
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(eq(emergencyOutgoingMessages.id, id)).run();
    this.changed();
  }

  markDeliveryUnknown(id: number, error: string): void {
    this.db.update(emergencyOutgoingMessages).set({
      status: 'delivery_unknown', last_error: error, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(emergencyOutgoingMessages.id, id),
      eq(emergencyOutgoingMessages.status, 'sending'),
    )).run();
    this.changed();
  }

  releaseClaim(id: number, reason: string): void {
    this.db.update(emergencyOutgoingMessages).set({
      status: 'pending',
      attempt_count: sql`max(0, ${emergencyOutgoingMessages.attempt_count} - 1)`,
      last_error: reason,
      next_attempt_at: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(emergencyOutgoingMessages.id, id),
      eq(emergencyOutgoingMessages.status, 'sending'),
    )).run();
    this.changed();
  }

  retryDeliveryUnknown(id: string): boolean {
    const rowId = parseEmergencyId(id);
    if (!rowId) return false;
    const result = this.db.update(emergencyOutgoingMessages).set({
      status: 'pending', attempt_count: 0, next_attempt_at: null, last_error: null,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(emergencyOutgoingMessages.id, rowId),
      eq(emergencyOutgoingMessages.status, 'delivery_unknown'),
    )).run();
    if (result.changes > 0) this.changed();
    return result.changes > 0;
  }

  remove(id: string): 'removed' | 'conflict' | null {
    const rowId = parseEmergencyId(id);
    if (!rowId) return null;
    const result = this.db.update(emergencyOutgoingMessages).set({
      status: 'cancelled', updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(emergencyOutgoingMessages.id, rowId),
      eq(emergencyOutgoingMessages.status, 'pending'),
    )).run();
    this.changed();
    return result.changes > 0 ? 'removed' : 'conflict';
  }
}

const orNullOrDue = (now: number): SQL | undefined => or(
  isNull(emergencyOutgoingMessages.next_attempt_at),
  lte(emergencyOutgoingMessages.next_attempt_at, toIso(now)),
);
