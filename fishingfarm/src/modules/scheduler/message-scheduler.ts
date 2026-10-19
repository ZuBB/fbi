import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';

const DEFAULT_PROCESSING_BATCH_SIZE = 100;
const MAXIMUM_DELIVERY_ATTEMPTS = 3;
const SECOND_RETRY_DELAY_MS = 2_000;

const TAIL_VALUE = 'tail';
const SKIPPED_VALUE = 'skipped';
const REMOVED_VALUE = 'removed';
const CONFLICT_VALUE = 'conflict';
const PAUSE_DEADLINE_VALUE = 'Pause deadline';
const PENDING_VALUE = 'pending';
const SENDING_VALUE = 'sending';
const REJECTED_VALUE = 'rejected';
const CONSECUTIVE_DUPLICATE_VALUE = 'consecutive_duplicate';
const LAST_ATTEMPT_AT_VALUE = 'last_attempt_at';
const CLAIMED_VALUE = 'claimed';
const SENT_VALUE = 'sent';
const FAILED_VALUE = 'failed';
const DELIVERY_UNKNOWN_VALUE = 'delivery_unknown';
const RELEASED_VALUE = 'released';
const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const ORDINAL_VALUE = 'ordinal';
const OMIT_STALE_VALUE = 'omit-stale';
const TIMED_VALUE = 'timed';
const ONCE_VALUE = 'once';
const COMPLETED_VALUE = 'completed';
const ACTIVE_VALUE = 'active';
const NORMAL_PAUSE_SCOPE = 'normal';
const ALL_PAUSE_SCOPE = 'all';
const MAINTENANCE_SCHEDULE_PREFIX = 'maintenance:';
const FIRST_RECOVERY_RETRY_SECONDS = 3;
const SECOND_RECOVERY_RETRY_SECONDS = 5;
const THIRD_RECOVERY_RETRY_SECONDS = 7;
const RECOVERY_RETRY_SECONDS = [
  FIRST_RECOVERY_RETRY_SECONDS,
  SECOND_RECOVERY_RETRY_SECONDS,
  THIRD_RECOVERY_RETRY_SECONDS,
] as const;
const RECOVERY_FILLER_LEAD_MS = 1_000;
const EXPIRED_VALUE = 'expired';
const RECOVERED_CLAIM_VALUE = 'claim recovered after restart';
const FILLER_OCCURRENCE_PREFIX = 'filler:execution:';

// oxlint-disable max-lines -- orchestration façade; queue and inspection concerns live separately
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  max,
  min,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/client.js';
import {
  deliveryAttempts,
  messageSchedulerState,
  outgoingCommands,
  scheduledActions,
  inventory,
  schedulerPauses,
  type OutgoingCommandLane,
  type OutgoingCommandRow,
  type ScheduledActionRow,
} from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import type { Logger } from '../../shared/index.js';
import { selectFillerCommand } from '../../shared/protocol/commands/filler.js';
import {
  PLAYER_WATER_POSITION_STATE,
  parsePlayerWaterPositionState,
  WATER_RECOVERY_SERIES_ID,
} from '../../shared/protocol/player-water-position.js';
import {
  DurableEmergencyQueue,
  DurableOrdinalQueue,
  DurableTimedQueue,
  DurableUrgentQueue,
} from './durable-queues.js';
import { createSchedulerInspection } from './scheduler-inspection.js';
import type {
  ClaimedSchedulerMessage,
  PauseState,
  RemoveResult,
  SchedulerId,
  SchedulerInspection,
  SchedulerMessageInput,
  TimedEntry,
} from './scheduler.types.js';
import {
  DEFAULT_PRIORITY,
  DUPLICATE_INTERVAL_MS,
  MIN_SEND_INTERVAL_MS,
  OUTGOING_ID_PREFIX,
  RECONSIDERATION_HORIZON_MS,
  parseOutgoingId,
  resolveMessage,
  toIso,
  validateDate,
} from './scheduler.utils.js';

type ChangeListener = () => void;
type SentListener = (message: ClaimedSchedulerMessage) => void;

const commandId = (id: number): string => `${OUTGOING_ID_PREFIX}${id}`;
const isMaintenanceAction = (id?: string): boolean =>
  id?.startsWith(MAINTENANCE_SCHEDULE_PREFIX) === true;

export class MessageScheduler {
  private readonly changeListeners = new Set<ChangeListener>();
  private readonly sentListeners = new Set<SentListener>();
  readonly emergency = new DurableEmergencyQueue(this);
  readonly urgent = new DurableUrgentQueue(this);
  readonly ordinal = new DurableOrdinalQueue(this);
  readonly timed = new DurableTimedQueue(this);

  constructor(
    readonly db: AppDatabase,
    readonly logger: Logger,
    readonly nowMs: () => number = Date.now,
  ) {}

  onChange(listener: ChangeListener): () => boolean {
    this.changeListeners.add(listener);
    return (): boolean => this.changeListeners.delete(listener);
  }

  onSent(listener: SentListener): () => boolean {
    this.sentListeners.add(listener);
    return (): boolean => this.sentListeners.delete(listener);
  }

  wasCommandDeliveryAttemptedRecently(options: {
    channel: string;
    message: string;
    observedAt: string;
    withinMs: number;
  }): boolean {
    const observedAtMs = Date.parse(options.observedAt);
    if (!Number.isFinite(observedAtMs) || options.withinMs < 0) return false;
    const sentAfter = toIso(observedAtMs - options.withinMs);

    return (
      this.db
        .select({ id: outgoingCommands.id })
        .from(outgoingCommands)
        .where(
          and(
            eq(outgoingCommands.channel, options.channel),
            eq(outgoingCommands.message, options.message),
            or(
              and(
                eq(outgoingCommands.status, SENT_VALUE),
                gte(outgoingCommands.sent_at, sentAfter),
                lte(outgoingCommands.sent_at, options.observedAt),
              ),
              and(
                eq(outgoingCommands.status, DELIVERY_UNKNOWN_VALUE),
                gte(outgoingCommands.last_attempt_at, sentAfter),
                lte(outgoingCommands.last_attempt_at, options.observedAt),
              ),
            ),
          ),
        )
        .limit(1)
        .get() !== undefined
    );
  }

  notifyChange(): void {
    for (const listener of this.changeListeners) listener();
  }

  // oxlint-disable-next-line complexity
  enqueue(
    input: SchedulerMessageInput,
    lane: OutgoingCommandLane,
    priority = DEFAULT_PRIORITY,
    position: 'head' | 'tail' = TAIL_VALUE,
  ): string {
    const message = resolveMessage(input);
    const bounds = this.db
      .select({
        min: min(outgoingCommands.queue_position),
        max: max(outgoingCommands.queue_position),
      })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.lane, lane),
          eq(outgoingCommands.status, 'pending'),
        ),
      )
      .get();
    const queuePosition =
      position === 'head' ? (bounds?.min ?? 0) - 1 : (bounds?.max ?? 0) + 1;
    const result = this.db
      .insert(outgoingCommands)
      .values({
        channel: message.channel,
        message: message.message,
        skip_command_sending: message.skipCommandSending ? 1 : 0,
        lane,
        priority,
        queue_position: queuePosition,
        origin_occurrence_id: message.originOccurrenceId ?? null,
        origin_series_id: message.originSeriesId ?? null,
        required_position: message.requiredPosition ?? null,
        player_id: message.playerId ?? null,
        execution_id: message.executionId ?? null,
        expires_at: message.expiresAt ? message.expiresAt.toISOString() : null,
        status: message.skipCommandSending ? 'skipped' : 'pending',
      })
      .onConflictDoNothing()
      .returning({ id: outgoingCommands.id })
      .get();
    const persisted =
      result ??
      (message.originOccurrenceId
        ? this.db
            .select({ id: outgoingCommands.id })
            .from(outgoingCommands)
            .where(
              eq(
                outgoingCommands.origin_occurrence_id,
                message.originOccurrenceId,
              ),
            )
            .limit(1)
            .get()
        : null);
    if (!persisted) throw new Error('Failed to persist outgoing command.');
    if (message.skipCommandSending) {
      if (result) this.recordAttempt(result.id, 0, SKIPPED_VALUE);
    }
    this.notifyChange();
    return commandId(persisted.id);
  }

  async remove(id: SchedulerId): Promise<RemoveResult> {
    const persistentId = this.resolveCommandId(id);
    if (persistentId) {
      const result = this.db
        .update(outgoingCommands)
        .set({
          status: 'cancelled',
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(outgoingCommands.id, persistentId),
            eq(outgoingCommands.status, 'pending'),
          ),
        )
        .run();
      this.notifyChange();
      return result.changes > 0 ? REMOVED_VALUE : CONFLICT_VALUE;
    }
    return this.timed.remove(id);
  }

  pause(reason: string): void {
    this.setPause(reason, null, NORMAL_PAUSE_SCOPE);
  }

  async pauseUntil(reason: string, until: Date): Promise<void> {
    validateDate(until, PAUSE_DEADLINE_VALUE);
    this.setPause(reason, until.toISOString(), NORMAL_PAUSE_SCOPE);
  }

  async pauseAllUntil(reason: string, until: Date): Promise<void> {
    validateDate(until, PAUSE_DEADLINE_VALUE);
    const existing = this.db
      .select()
      .from(schedulerPauses)
      .where(eq(schedulerPauses.reason, reason))
      .get();
    const existingUntilMs = existing?.until ? Date.parse(existing.until) : NaN;
    const requestedUntilMs = until.getTime();
    const effectiveUntilMs = Number.isFinite(existingUntilMs)
      ? Math.max(existingUntilMs, requestedUntilMs)
      : requestedUntilMs;

    this.advanceRecurringSchedules(effectiveUntilMs);
    this.setPause(reason, toIso(effectiveUntilMs), ALL_PAUSE_SCOPE);
  }

  async resume(reason: string): Promise<void> {
    const result = this.db
      .delete(schedulerPauses)
      .where(eq(schedulerPauses.reason, reason))
      .run();
    if (result.changes > 0) {
      this.logger.info('Scheduler resumed', { reason });
    }
    this.notifyChange();
  }

  getPauseState(): PauseState[] {
    this.clearExpiredPauses();
    return this.db
      .select()
      .from(schedulerPauses)
      .orderBy(asc(schedulerPauses.reason))
      .all()
      .map(
        (row): PauseState => ({
          reason: row.reason,
          scope: row.scope,
          until: row.until === null ? null : new Date(row.until),
        }),
      );
  }

  recoverClaims(): void {
    // A dispatcher command may already have reached the game, so it is never
    // resent blindly; its owner decides from observed state.
    this.db
      .update(outgoingCommands)
      .set({
        status: DELIVERY_UNKNOWN_VALUE,
        last_error: RECOVERED_CLAIM_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.status, SENDING_VALUE),
          isNotNull(outgoingCommands.execution_id),
        ),
      )
      .run();
    this.db
      .update(outgoingCommands)
      .set({
        status: PENDING_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingCommands.status, SENDING_VALUE))
      .run();
  }

  expireOverdueCommands(): number {
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: EXPIRED_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.status, PENDING_VALUE),
          lte(outgoingCommands.expires_at, toIso(this.nowMs())),
        ),
      )
      .run();
    if (result.changes > 0) this.notifyChange();
    return result.changes;
  }

  materializeDueActions(limit = DEFAULT_PROCESSING_BATCH_SIZE): number {
    this.clearExpiredPauses();
    const hardPaused =
      this.db
        .select({ reason: schedulerPauses.reason })
        .from(schedulerPauses)
        .where(eq(schedulerPauses.scope, ALL_PAUSE_SCOPE))
        .limit(1)
        .get() != null;
    if (hardPaused) return 0;

    const now = this.nowMs();
    let materialized = 0;
    while (materialized < limit) {
      const action = this.db
        .select()
        .from(scheduledActions)
        .where(
          and(
            eq(scheduledActions.status, 'active'),
            lte(scheduledActions.next_run_at, toIso(now)),
          ),
        )
        .orderBy(asc(scheduledActions.next_run_at), asc(scheduledActions.id))
        .limit(1)
        .get();
      if (!action || !this.materialize(action, now)) break;
      materialized += 1;
    }
    if (materialized > 0) this.notifyChange();
    return materialized;
  }

  async claimNext(): Promise<ClaimedSchedulerMessage | null> {
    this.clearExpiredPauses();
    this.expireOverdueCommands();
    const pauses = this.db
      .select({ scope: schedulerPauses.scope })
      .from(schedulerPauses)
      .all();
    const hardPaused = pauses.some(
      (pause): boolean => pause.scope === ALL_PAUSE_SCOPE,
    );
    const lanes: OutgoingCommandLane[] = hardPaused
      ? []
      : pauses.length > 0
        ? ['emergency']
        : ['emergency', 'urgent', 'timed', 'ordinal'];
    for (const lane of lanes) {
      const candidate = this.findCandidate(lane);
      if (!candidate) continue;
      if (this.isConsecutiveDuplicate(candidate)) {
        const filler = this.claimFillerBefore(candidate);
        if (filler) return filler;
        this.db
          .update(outgoingCommands)
          .set({
            status: REJECTED_VALUE,
            rejection_reason: CONSECUTIVE_DUPLICATE_VALUE,
            updated_at: sql`CURRENT_TIMESTAMP`,
          })
          .where(eq(outgoingCommands.id, candidate.id))
          .run();
        if (isMaintenanceAction(candidate.origin_series_id ?? undefined)) {
          this.logger.warn(
            `Maintenance action rejected: action=${candidate.origin_series_id} outgoing=${commandId(candidate.id)} reason=${CONSECUTIVE_DUPLICATE_VALUE} message=${candidate.message}`,
          );
        }
        continue;
      }
      const attempt = candidate.attempt_count + 1;
      const result = this.db
        .update(outgoingCommands)
        .set({
          status: 'sending',
          attempt_count: attempt,
          last_attempt_at: toIso(this.nowMs()),
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(outgoingCommands.id, candidate.id),
            eq(outgoingCommands.status, 'pending'),
          ),
        )
        .run();
      if (result.changes === 0) continue;
      this.setState(LAST_ATTEMPT_AT_VALUE, toIso(this.nowMs()));
      this.recordAttempt(candidate.id, attempt, CLAIMED_VALUE);
      if (isMaintenanceAction(candidate.origin_series_id ?? undefined)) {
        this.logger.info(
          `Maintenance action claimed: action=${candidate.origin_series_id} outgoing=${commandId(candidate.id)} attempt=${attempt} message=${candidate.message}`,
        );
      }
      return this.toClaimed(candidate, attempt);
    }
    return null;
  }

  millisecondsUntilNextAttempt(): number {
    const value = this.getState('last_attempt_at');
    if (!value) return 0;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed)
      ? Math.max(0, parsed + MIN_SEND_INTERVAL_MS - this.nowMs())
      : 0;
  }

  nextTimedDelayMs(): number | null {
    const next = this.db
      .select({ at: outgoingCommands.available_at })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, 'pending'),
          eq(outgoingCommands.lane, 'timed'),
        ),
      )
      .orderBy(asc(outgoingCommands.available_at))
      .limit(1)
      .get()?.at;
    return next ? Math.max(0, Date.parse(next) - this.nowMs()) : null;
  }

  hasOutstandingSeriesWork(seriesId: string): boolean {
    return (
      this.db
        .select({ id: outgoingCommands.id })
        .from(outgoingCommands)
        .where(
          and(
            eq(outgoingCommands.origin_series_id, seriesId),
            or(
              eq(outgoingCommands.status, PENDING_VALUE),
              eq(outgoingCommands.status, SENDING_VALUE),
              and(
                eq(outgoingCommands.status, SENT_VALUE),
                isNull(outgoingCommands.bot_processed_at),
              ),
            ),
          ),
        )
        .limit(1)
        .get() !== undefined
    );
  }

  markSent(message: ClaimedSchedulerMessage): void {
    const id = this.resolveCommandId(message.id);
    if (!id) return;
    const now = toIso(this.nowMs());
    this.db
      .update(outgoingCommands)
      .set({
        status: SENT_VALUE,
        sent_at: now,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingCommands.id, id))
      .run();
    this.recordAttempt(id, message.attemptCount, SENT_VALUE);
    this.logMaintenanceOutcome(message, SENT_VALUE);
    this.notifyChange();
  }

  markFailed(message: ClaimedSchedulerMessage, error: string): void {
    const id = this.resolveCommandId(message.id);
    if (!id) return;
    const terminal = message.attemptCount >= MAXIMUM_DELIVERY_ATTEMPTS;
    this.db
      .update(outgoingCommands)
      .set({
        status: terminal ? FAILED_VALUE : PENDING_VALUE,
        last_error: error,
        next_attempt_at: terminal
          ? null
          : toIso(
              this.nowMs() +
                (message.attemptCount === 1
                  ? MILLISECONDS_PER_SECOND
                  : SECOND_RETRY_DELAY_MS),
            ),
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingCommands.id, id))
      .run();
    this.recordAttempt(id, message.attemptCount, FAILED_VALUE, error);
    this.logMaintenanceOutcome(
      message,
      terminal ? FAILED_VALUE : PENDING_VALUE,
      error,
    );
    this.notifyChange();
  }

  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    const id = this.resolveCommandId(message.id);
    if (!id) return;
    this.db
      .update(outgoingCommands)
      .set({
        status: DELIVERY_UNKNOWN_VALUE,
        last_error: error,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, id),
          eq(outgoingCommands.status, SENDING_VALUE),
        ),
      )
      .run();
    this.recordAttempt(id, message.attemptCount, DELIVERY_UNKNOWN_VALUE, error);
    this.logMaintenanceOutcome(message, DELIVERY_UNKNOWN_VALUE, error);
    this.notifyChange();
  }

  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const id = this.resolveCommandId(message.id);
    if (!id) return;
    this.db
      .update(outgoingCommands)
      .set({
        status: PENDING_VALUE,
        attempt_count: sql`max(0, ${outgoingCommands.attempt_count} - 1)`,
        last_error: reason,
        next_attempt_at: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, id),
          eq(outgoingCommands.status, SENDING_VALUE),
        ),
      )
      .run();
    this.recordAttempt(id, message.attemptCount, RELEASED_VALUE, reason);
    this.logMaintenanceOutcome(message, RELEASED_VALUE, reason);
    this.notifyChange();
  }

  retryDeliveryUnknown(id: SchedulerId): boolean {
    const persistentId = this.resolveCommandId(id);
    if (!persistentId) return false;
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: 'pending',
        attempt_count: 0,
        next_attempt_at: null,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, persistentId),
          eq(outgoingCommands.status, 'delivery_unknown'),
        ),
      )
      .run();
    if (result.changes > 0) this.notifyChange();
    return result.changes > 0;
  }

  processSentOutcomes(limit = DEFAULT_PROCESSING_BATCH_SIZE): number {
    const rows = this.db
      .select()
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, 'sent'),
          isNull(outgoingCommands.bot_processed_at),
        ),
      )
      .orderBy(asc(outgoingCommands.sent_at), asc(outgoingCommands.id))
      .limit(limit)
      .all();
    for (const row of rows) {
      const claimed = this.toClaimed(row, row.attempt_count);
      for (const listener of this.sentListeners) listener(claimed);
      this.db
        .update(outgoingCommands)
        .set({
          bot_processed_at: toIso(this.nowMs()),
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(outgoingCommands.id, row.id),
            isNull(outgoingCommands.bot_processed_at),
          ),
        )
        .run();
    }
    return rows.length;
  }

  list(): {
    emergency: OutgoingCommandRow[];
    urgent: OutgoingCommandRow[];
    timed: TimedEntry[];
    ordinal: OutgoingCommandRow[];
    paused: PauseState[];
  } {
    return {
      emergency: this.listLane(EMERGENCY_VALUE),
      urgent: this.listLane(URGENT_VALUE),
      timed: this.timed.list(),
      ordinal: this.listLane(ORDINAL_VALUE),
      paused: this.getPauseState(),
    };
  }

  inspect(): SchedulerInspection {
    return createSchedulerInspection(this);
  }

  private setPause(
    reason: string,
    until: string | null,
    scope: 'normal' | 'all',
  ): void {
    this.db
      .insert(schedulerPauses)
      .values({ reason, scope, until })
      .onConflictDoUpdate({
        target: schedulerPauses.reason,
        set: { scope, until, updated_at: sql`CURRENT_TIMESTAMP` },
      })
      .run();
    this.logger.info('Scheduler paused', { reason, scope, until });
    this.notifyChange();
  }

  private advanceRecurringSchedules(untilMs: number): void {
    const actions = this.db
      .select()
      .from(scheduledActions)
      .where(
        and(
          eq(scheduledActions.status, ACTIVE_VALUE),
          eq(scheduledActions.schedule_type, 'series'),
        ),
      )
      .all();

    for (const action of actions) {
      if (action.every_seconds === null) continue;
      const currentMs = Date.parse(action.next_run_at);
      const intervalMs = action.every_seconds * MILLISECONDS_PER_SECOND;
      if (
        !Number.isFinite(currentMs) ||
        currentMs >= untilMs ||
        intervalMs <= 0
      )
        continue;

      const intervalsToSkip = Math.ceil((untilMs - currentMs) / intervalMs);
      const nextMs = currentMs + intervalsToSkip * intervalMs;
      this.db
        .update(scheduledActions)
        .set({
          next_run_at: toIso(nextMs),
          status:
            action.end_at && nextMs > Date.parse(action.end_at)
              ? COMPLETED_VALUE
              : ACTIVE_VALUE,
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(scheduledActions.id, action.id),
            eq(scheduledActions.next_run_at, action.next_run_at),
          ),
        )
        .run();
    }
  }

  private clearExpiredPauses(): void {
    const now = toIso(this.nowMs());
    const expiredPauses = this.db
      .select({
        reason: schedulerPauses.reason,
        scope: schedulerPauses.scope,
        until: schedulerPauses.until,
      })
      .from(schedulerPauses)
      .where(
        and(
          sql`${schedulerPauses.until} IS NOT NULL`,
          lte(schedulerPauses.until, now),
        ),
      )
      .all();
    const expiredHardPauseDeadlines = this.db
      .select({ until: schedulerPauses.until })
      .from(schedulerPauses)
      .where(
        and(
          eq(schedulerPauses.scope, ALL_PAUSE_SCOPE),
          sql`${schedulerPauses.until} IS NOT NULL`,
          lte(schedulerPauses.until, now),
        ),
      )
      .all()
      .map((pause): number => Date.parse(pause.until ?? ''))
      .filter(Number.isFinite);
    if (expiredHardPauseDeadlines.length > 0) {
      this.advanceRecurringSchedules(Math.max(...expiredHardPauseDeadlines));
    }

    const result = this.db
      .delete(schedulerPauses)
      .where(
        and(
          sql`${schedulerPauses.until} IS NOT NULL`,
          lte(schedulerPauses.until, now),
        ),
      )
      .run();
    if (result.changes > 0) {
      for (const pause of expiredPauses) {
        this.logger.info('Scheduler pause expired', pause);
      }
      this.notifyChange();
    }
  }

  private materialize(action: ScheduledActionRow, now: number): boolean {
    const scheduledAt = Date.parse(action.next_run_at);
    if (!Number.isFinite(scheduledAt)) return false;
    const occurrenceId = `occ:${action.id}:${scheduledAt}`;
    const stale = scheduledAt < now - RECONSIDERATION_HORIZON_MS;
    this.db.transaction((tx): void => {
      if (!(stale && action.missed_policy === OMIT_STALE_VALUE)) {
        if (action.id === WATER_RECOVERY_SERIES_ID) {
          tx.insert(outgoingCommands)
            .values({
              channel: action.channel,
              message: selectFillerCommand(),
              skip_command_sending: 0,
              lane: TIMED_VALUE,
              priority: DEFAULT_PRIORITY,
              queue_position: scheduledAt,
              available_at: action.next_run_at,
              origin_occurrence_id: `${occurrenceId}:filler`,
              origin_series_id: action.id,
              status: PENDING_VALUE,
            })
            .onConflictDoNothing()
            .run();
        }
        const commandAt =
          action.id === WATER_RECOVERY_SERIES_ID
            ? scheduledAt + RECOVERY_FILLER_LEAD_MS
            : scheduledAt;
        tx.insert(outgoingCommands)
          .values({
            channel: action.channel,
            message: action.message,
            skip_command_sending: action.skip_command_sending,
            lane: TIMED_VALUE,
            priority: DEFAULT_PRIORITY,
            queue_position: commandAt,
            available_at: toIso(commandAt),
            origin_occurrence_id: occurrenceId,
            origin_series_id: action.id,
            required_position: action.required_position,
            status:
              action.skip_command_sending === 1 ? SKIPPED_VALUE : PENDING_VALUE,
          })
          .onConflictDoNothing()
          .run();
      }
      if (
        action.schedule_type === ONCE_VALUE ||
        action.every_seconds === null
      ) {
        tx.update(scheduledActions)
          .set({
            status: COMPLETED_VALUE,
            updated_at: sql`CURRENT_TIMESTAMP`,
          })
          .where(
            and(
              eq(scheduledActions.id, action.id),
              eq(scheduledActions.next_run_at, action.next_run_at),
            ),
          )
          .run();
      } else {
        const intervalSeconds = this.getRecurringIntervalSeconds(action);
        const next = scheduledAt + intervalSeconds * MILLISECONDS_PER_SECOND;
        tx.update(scheduledActions)
          .set({
            next_run_at: toIso(next),
            every_seconds: intervalSeconds,
            status:
              action.end_at && next > Date.parse(action.end_at)
                ? COMPLETED_VALUE
                : ACTIVE_VALUE,
            updated_at: sql`CURRENT_TIMESTAMP`,
          })
          .where(
            and(
              eq(scheduledActions.id, action.id),
              eq(scheduledActions.next_run_at, action.next_run_at),
            ),
          )
          .run();
      }
    });
    if (isMaintenanceAction(action.id)) {
      const outcome =
        stale && action.missed_policy === OMIT_STALE_VALUE
          ? 'omitted-stale'
          : 'queued';
      this.logger.info(
        `Maintenance action materialized: action=${action.id} occurrence=${occurrenceId} scheduled=${action.next_run_at} materialized=${toIso(now)} outcome=${outcome} message=${action.message}`,
      );
    }
    return true;
  }

  private getRecurringIntervalSeconds(action: ScheduledActionRow): number {
    if (action.id !== WATER_RECOVERY_SERIES_ID) return action.every_seconds!;
    const attempts = this.db
      .select({ id: outgoingCommands.id })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.origin_series_id, action.id),
          eq(outgoingCommands.message, action.message),
        ),
      )
      .all().length;
    const index = Math.min(attempts - 1, RECOVERY_RETRY_SECONDS.length - 1);
    return RECOVERY_RETRY_SECONDS[Math.max(0, index)];
  }

  private logMaintenanceOutcome(
    message: ClaimedSchedulerMessage,
    outcome: string,
    detail?: string,
  ): void {
    if (!isMaintenanceAction(message.originSeriesId)) return;
    const suffix = detail ? ` detail=${detail}` : '';
    this.logger.info(
      `Maintenance action outcome: action=${message.originSeriesId} outgoing=${message.id} attempt=${message.attemptCount} outcome=${outcome} message=${message.message}${suffix}`,
    );
  }

  private findCandidate(lane: OutgoingCommandLane): OutgoingCommandRow | null {
    const now = toIso(this.nowMs());
    const query = this.db
      .select()
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.lane, lane),
          eq(outgoingCommands.status, 'pending'),
          or(
            isNull(outgoingCommands.available_at),
            lte(outgoingCommands.available_at, now),
          ),
          or(
            isNull(outgoingCommands.next_attempt_at),
            lte(outgoingCommands.next_attempt_at, now),
          ),
          or(
            isNull(outgoingCommands.expires_at),
            gt(outgoingCommands.expires_at, now),
          ),
        ),
      );
    const rows =
      lane === 'ordinal'
        ? query
            .orderBy(
              asc(outgoingCommands.priority),
              asc(outgoingCommands.queue_position),
            )
            .all()
        : query
            .orderBy(
              asc(outgoingCommands.queue_position),
              asc(outgoingCommands.id),
            )
            .all();
    return (
      rows.find((row): boolean => this.meetsPositionRequirement(row)) ?? null
    );
  }

  private meetsPositionRequirement(row: OutgoingCommandRow): boolean {
    if (!row.required_position) return true;
    const targetPlayer =
      `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
    const state = this.db
      .select({ state: inventory.state })
      .from(inventory)
      .where(
        and(
          eq(inventory.object_type, PLAYER_WATER_POSITION_STATE),
          eq(inventory.player, targetPlayer),
        ),
      )
      .limit(1)
      .get();
    return state
      ? parsePlayerWaterPositionState(state.state)?.position ===
          row.required_position
      : false;
  }

  // Twitch drops a message identical to the previous one within 30 s. A
  // dispatcher command keeps its place and a filler goes out first instead.
  private claimFillerBefore(
    candidate: OutgoingCommandRow,
  ): ClaimedSchedulerMessage | null {
    if (!candidate.execution_id) return null;
    const attemptAt = toIso(this.nowMs());
    const filler = this.db
      .insert(outgoingCommands)
      .values({
        channel: candidate.channel,
        message: selectFillerCommand(),
        lane: candidate.lane,
        priority: candidate.priority,
        queue_position: candidate.queue_position,
        origin_occurrence_id: `${FILLER_OCCURRENCE_PREFIX}${candidate.execution_id}`,
        player_id: candidate.player_id,
        status: SENDING_VALUE,
        attempt_count: 1,
        last_attempt_at: attemptAt,
      })
      .onConflictDoNothing()
      .returning()
      .get();
    if (!filler) return null;
    this.setState(LAST_ATTEMPT_AT_VALUE, attemptAt);
    this.recordAttempt(filler.id, 1, CLAIMED_VALUE);
    return this.toClaimed(filler, 1);
  }

  // Twitch's duplicate rule is per account. Rows without a player belong to
  // the configured sender account, whose player ID is its Twitch user ID.
  private sameAccount(playerId: string | null): SQL | undefined {
    const senderId = runtimeConfig.chatter.senderUserId;
    if (playerId === null || playerId === senderId) {
      return or(
        isNull(outgoingCommands.player_id),
        eq(outgoingCommands.player_id, senderId),
      );
    }
    return eq(outgoingCommands.player_id, playerId);
  }

  private isConsecutiveDuplicate(candidate: OutgoingCommandRow): boolean {
    if (candidate.origin_series_id === WATER_RECOVERY_SERIES_ID) return false;
    const last = this.db
      .select({
        message: outgoingCommands.message,
        sentAt: outgoingCommands.sent_at,
      })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, 'sent'),
          this.sameAccount(candidate.player_id),
        ),
      )
      .orderBy(desc(outgoingCommands.sent_at), desc(outgoingCommands.id))
      .limit(1)
      .get();
    if (last?.message !== candidate.message || !last.sentAt) return false;
    const sentAt = Date.parse(last.sentAt);
    return (
      Number.isFinite(sentAt) && this.nowMs() - sentAt < DUPLICATE_INTERVAL_MS
    );
  }

  private toClaimed(
    row: OutgoingCommandRow,
    attemptCount: number,
  ): ClaimedSchedulerMessage {
    return {
      id: row.legacy_id ?? commandId(row.id),
      channel: row.channel,
      message: row.message,
      skipCommandSending: row.skip_command_sending === 1,
      source: row.lane,
      attemptCount,
      originOccurrenceId: row.origin_occurrence_id ?? undefined,
      originSeriesId: row.origin_series_id ?? undefined,
      requiredPosition: row.required_position ?? undefined,
      executionId: row.execution_id ?? undefined,
      playerId: row.player_id ?? undefined,
    };
  }

  private recordAttempt(
    id: number,
    attempt: number,
    outcome:
      | 'claimed'
      | 'sent'
      | 'failed'
      | 'delivery_unknown'
      | 'released'
      | 'skipped',
    error?: string,
  ): void {
    this.db
      .insert(deliveryAttempts)
      .values({
        outgoing_command_id: id,
        attempt_number: attempt,
        outcome,
        error: error ?? null,
        occurred_at: toIso(this.nowMs()),
      })
      .run();
  }

  listLane(lane: OutgoingCommandLane): OutgoingCommandRow[] {
    return this.db
      .select()
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.lane, lane),
          eq(outgoingCommands.status, PENDING_VALUE),
        ),
      )
      .orderBy(asc(outgoingCommands.queue_position), asc(outgoingCommands.id))
      .all();
  }

  private getState(key: string): string | null {
    const row = this.db
      .select({ value: messageSchedulerState.value })
      .from(messageSchedulerState)
      .where(eq(messageSchedulerState.key, key))
      .limit(1)
      .get();
    return row?.value ?? null;
  }

  resolveCommandId(id: string): number | null {
    const legacy = this.db
      .select({ id: outgoingCommands.id })
      .from(outgoingCommands)
      .where(eq(outgoingCommands.legacy_id, id))
      .limit(1)
      .get()?.id;
    if (legacy !== undefined) return legacy;
    return parseOutgoingId(id);
  }

  private setState(key: string, value: string): void {
    this.db
      .insert(messageSchedulerState)
      .values({ key, value })
      .onConflictDoUpdate({
        target: messageSchedulerState.key,
        set: { value, updated_at: sql`CURRENT_TIMESTAMP` },
      })
      .run();
  }
}

export type * from './scheduler.types.js';
