// oxlint-disable max-lines -- orchestration façade; queue and inspection concerns live separately
import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  lte,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/client.js';
import { PlayersRepository } from '../../infra/db/repositories/players-repository.js';
import {
  deliveryAttempts,
  messageSchedulerState,
  outgoingCommands,
  type OutgoingCommandRow,
} from '../../infra/db/schema.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import type { Logger } from '../../shared/index.js';
import { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import { selectFillerCommand } from '../../shared/protocol/commands/filler.js';
import {
  DurableEmergencyQueue,
  DurableProbeQueue,
  DurableUrgentQueue,
} from './durable-queues.js';
import { createSchedulerInspection } from './scheduler-inspection.js';
import { SchedulerPauses } from './scheduler-pauses.js';
import type {
  ClaimedSchedulerMessage,
  PauseState,
  ResolvedMessage,
  SchedulerId,
  SchedulerInspection,
  SchedulerLane,
  SchedulerMessageInput,
} from './scheduler.types.js';
import {
  DUPLICATE_INTERVAL_MS,
  MAX_RESENDS,
  MIN_SEND_INTERVAL_MS,
  OUTGOING_ID_PREFIX,
  parseOutgoingId,
  RESEND_CUTOFF_MS,
  RESEND_DELAY_MS,
  RESEND_WINDOW_CLOSED_REASON,
  resolveMessage,
  toIso,
  validateDate,
} from './scheduler.utils.js';

type ChangeListener = () => void;
type SentListener = (message: ClaimedSchedulerMessage) => void;
type AttemptOutcome = typeof deliveryAttempts.$inferInsert.outcome;

const DEFAULT_PROCESSING_BATCH_SIZE = 100;
const MAXIMUM_DELIVERY_ATTEMPTS = 3;
const SECOND_RETRY_DELAY_MS = 2_000;
const MAXIMUM_CANDIDATES_PER_CLAIM = 50;

const SKIPPED_VALUE = 'skipped';
const PAUSE_DEADLINE_VALUE = 'Pause deadline';
const PENDING_VALUE = 'pending';
const SENDING_VALUE = 'sending';
const REJECTED_VALUE = 'rejected';
const CONSECUTIVE_DUPLICATE_VALUE = 'consecutive_duplicate';
const LAST_ATTEMPT_AT_VALUE = 'last_attempt_at';
const LAST_SENT_AT_VALUE = 'last_sent_at';
const CLAIMED_VALUE = 'claimed';
const SENT_VALUE = 'sent';
const FAILED_VALUE = 'failed';
const DELIVERY_UNKNOWN_VALUE = 'delivery_unknown';
const REDELIVERING_VALUE = 'redelivering';
const DUPLICATE_CONFIRMED_VALUE = 'duplicate_confirmed';
const RELEASED_VALUE = 'released';
const RESEND_PAUSED_VALUE = 'resend held by a pause';
const RESEND_YIELDED_VALUE = 'resend yielded to an earlier lane';
const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const PROBE_VALUE = 'probe';
const ALL_PAUSE_SCOPE = 'all';
const NORMAL_PAUSE_SCOPE = 'normal';
const EXPIRED_VALUE = 'expired';
const RECOVERED_CLAIM_VALUE = 'claim recovered after restart';
const FILLER_OCCURRENCE_PREFIX = 'filler:execution:';
const FILLER_ANSWER_PREFIX = 'filler:outgoing:';
// Statuses of a command that left the outbox without reaching the chat.
const UNDELIVERED_STATUSES: ReadonlySet<string> = new Set([
  DELIVERY_UNKNOWN_VALUE,
  EXPIRED_VALUE,
  FAILED_VALUE,
  REJECTED_VALUE,
]);

const commandId = (id: number): string => `${OUTGOING_ID_PREFIX}${id}`;
// One filler per dispatcher execution, or per police answer, which is the
// only emergency-lane command.
const toFillerOccurrenceId = (row: OutgoingCommandRow): string | null => {
  if (row.execution_id) return `${FILLER_OCCURRENCE_PREFIX}${row.execution_id}`;
  if (row.lane === EMERGENCY_VALUE) return `${FILLER_ANSWER_PREFIX}${row.id}`;
  return null;
};
const lastAttemptKey = (playerId: string): string =>
  `${LAST_ATTEMPT_AT_VALUE}:${playerId}`;
const lastSentKey = (playerId: string): string =>
  `${LAST_SENT_AT_VALUE}:${playerId}`;

// A row without a readable first attempt is treated as out of its window.
const withinResendWindow = (row: OutgoingCommandRow, nowMs: number): boolean =>
  nowMs - Date.parse(row.first_attempt_at ?? row.last_attempt_at ?? '') <=
  RESEND_CUTOFF_MS;

// Rows from the removed timed and ordinal lanes may still be in history.
const toLane = (lane: OutgoingCommandRow['lane']): SchedulerLane =>
  lane === EMERGENCY_VALUE || lane === PROBE_VALUE ? lane : URGENT_VALUE;

const toNewCommand = (
  message: ResolvedMessage,
  lane: SchedulerLane,
  queuePosition: number,
): typeof outgoingCommands.$inferInsert => ({
  channel: message.channel,
  message: message.message,
  skip_command_sending: message.skipCommandSending ? 1 : 0,
  lane,
  queue_position: queuePosition,
  origin_occurrence_id: message.originOccurrenceId ?? null,
  player_id: message.playerId ?? null,
  execution_id: message.executionId ?? null,
  expires_at: message.expiresAt?.toISOString() ?? null,
  next_attempt_at: message.notBefore?.toISOString() ?? null,
  delivery_mode: message.deliveryMode ?? null,
  status: message.skipCommandSending ? SKIPPED_VALUE : PENDING_VALUE,
});

export class MessageScheduler {
  private readonly changeListeners = new Set<ChangeListener>();
  private readonly sentListeners = new Set<SentListener>();
  readonly emergency = new DurableEmergencyQueue(this);
  readonly urgent = new DurableUrgentQueue(this);
  readonly probe = new DurableProbeQueue(this);
  private readonly players: PlayersRepository;
  private readonly pauses: SchedulerPauses;

  constructor(
    readonly db: AppDatabase,
    readonly logger: Logger,
    readonly nowMs: () => number = Date.now,
  ) {
    this.players = new PlayersRepository(db);
    this.pauses = new SchedulerPauses(db, logger, nowMs, (): void =>
      this.notifyChange(),
    );
  }

  onChange(listener: ChangeListener): () => boolean {
    this.changeListeners.add(listener);
    return (): boolean => this.changeListeners.delete(listener);
  }

  onSent(listener: SentListener): () => boolean {
    this.sentListeners.add(listener);
    return (): boolean => this.sentListeners.delete(listener);
  }

  notifyChange(): void {
    for (const listener of this.changeListeners) listener();
  }

  enqueue(input: SchedulerMessageInput, lane: SchedulerLane): string {
    const message = resolveMessage(input);
    const bounds = this.db
      .select({ max: max(outgoingCommands.queue_position) })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.lane, lane),
          eq(outgoingCommands.status, PENDING_VALUE),
        ),
      )
      .get();
    const result = this.db
      .insert(outgoingCommands)
      .values(toNewCommand(message, lane, (bounds?.max ?? 0) + 1))
      .onConflictDoNothing()
      .returning({ id: outgoingCommands.id })
      .get();
    const persistedId = result?.id ?? this.findOccurrence(message);
    if (persistedId === null) {
      throw new Error('Failed to persist outgoing command.');
    }
    if (message.skipCommandSending && result) {
      this.recordAttempt(result.id, 0, SKIPPED_VALUE);
    }
    this.notifyChange();
    return commandId(persistedId);
  }

  // A pause with a player holds only that player; without one, everyone.
  pause(reason: string, playerId?: string): void {
    this.pauses.set(reason, null, NORMAL_PAUSE_SCOPE, playerId ?? null);
  }

  // Holds everyone and every lane but probe-passable ones, until resumed.
  pauseAll(reason: string): void {
    this.pauses.set(reason, null, ALL_PAUSE_SCOPE, null);
  }

  async pauseUntil(
    reason: string,
    until: Date,
    playerId?: string,
  ): Promise<void> {
    validateDate(until, PAUSE_DEADLINE_VALUE);
    this.pauses.set(
      reason,
      until.toISOString(),
      NORMAL_PAUSE_SCOPE,
      playerId ?? null,
    );
  }

  // Also holds emergency work, such as police answers.
  async pauseAllUntil(
    reason: string,
    until: Date,
    playerId?: string,
  ): Promise<void> {
    validateDate(until, PAUSE_DEADLINE_VALUE);
    this.pauses.extendAll(reason, until, playerId ?? null);
  }

  async resume(reason: string, playerId?: string): Promise<void> {
    this.pauses.resume(reason, playerId ?? null);
  }

  getPauseState(playerId?: string): PauseState[] {
    return this.pauses.list(playerId);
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

  // Each player's account has its own throttle and duplicate window, so each
  // player's sender claims only that player's commands.
  async claimNext(playerId: string): Promise<ClaimedSchedulerMessage | null> {
    this.expireOverdueCommands();
    const lanes = this.pauses.claimableLanes(playerId);
    const redelivery = this.findRedelivery(playerId);
    // Nothing else of this account may go out between an unconfirmed command
    // and its resend, or Twitch's duplicate check no longer proves delivery.
    if (redelivery && this.keepsRedelivering(redelivery, lanes, playerId)) {
      return this.claimResend(redelivery, playerId);
    }
    for (const lane of lanes) {
      const claimed = this.claimFromLane(lane, playerId);
      if (claimed) return claimed;
    }
    return null;
  }

  // Twitch drops a regular account's message that comes too soon after its
  // previous one reached the chat, so the gap counts from both the last
  // attempt and the last confirmation.
  millisecondsUntilNextAttempt(playerId: string): number {
    const latest = Math.max(
      this.getStateMs(lastAttemptKey(playerId)),
      this.getStateMs(lastSentKey(playerId)),
    );
    if (latest === 0) return 0;
    return Math.max(0, latest + MIN_SEND_INTERVAL_MS - this.nowMs());
  }

  markSent(message: ClaimedSchedulerMessage): void {
    this.confirmSent(message, SENT_VALUE);
  }

  // Twitch refused the message. On a resend, a duplicate means the original
  // landed; any other refusal leaves the resend's fate to markUnconfirmed.
  markFailed(
    message: ClaimedSchedulerMessage,
    error: string,
    duplicate = false,
  ): void {
    if (message.resend && duplicate) {
      this.confirmSent(message, DUPLICATE_CONFIRMED_VALUE, error);
      return;
    }
    if (message.resend) {
      this.markUnconfirmed(message, error);
      return;
    }
    const id = parseOutgoingId(message.id);
    if (!id) return;
    // A probe's first answer is the result; a retry would only test again.
    const terminal =
      message.source === PROBE_VALUE ||
      message.attemptCount >= MAXIMUM_DELIVERY_ATTEMPTS;
    const retryDelayMs =
      message.attemptCount === 1
        ? MILLISECONDS_PER_SECOND
        : SECOND_RETRY_DELAY_MS;
    this.db
      .update(outgoingCommands)
      .set({
        status: terminal ? FAILED_VALUE : PENDING_VALUE,
        last_error: error,
        next_attempt_at: terminal ? null : toIso(this.nowMs() + retryDelayMs),
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingCommands.id, id))
      .run();
    this.recordAttempt(id, message.attemptCount, FAILED_VALUE, error);
    this.notifyChange();
  }

  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    const id = parseOutgoingId(message.id);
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
    this.notifyChange();
  }

  // Twitch never confirmed the message. An ensure-mode command waits for a
  // resend while it may still have one; everything else is left to its owner.
  markUnconfirmed(message: ClaimedSchedulerMessage, error: string): void {
    const id = parseOutgoingId(message.id);
    if (!id) return;
    const row = this.db
      .select()
      .from(outgoingCommands)
      .where(eq(outgoingCommands.id, id))
      .get();
    if (!row || !this.mayResend(row, message.attemptCount)) {
      this.markDeliveryUnknown(message, error);
      return;
    }
    this.db
      .update(outgoingCommands)
      .set({
        status: REDELIVERING_VALUE,
        last_error: error,
        next_attempt_at: toIso(this.nowMs() + RESEND_DELAY_MS),
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, id),
          eq(outgoingCommands.status, SENDING_VALUE),
        ),
      )
      .run();
    this.recordAttempt(id, message.attemptCount, REDELIVERING_VALUE, error);
    this.notifyChange();
  }

  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const id = parseOutgoingId(message.id);
    if (!id) return;
    this.db
      .update(outgoingCommands)
      .set({
        // A resend never falls back to pending, where other rows could pass it.
        status: message.resend ? REDELIVERING_VALUE : PENDING_VALUE,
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
    this.notifyChange();
  }

  // Operator tool: requeue a command whose delivery could not be confirmed.
  retryDeliveryUnknown(id: SchedulerId): boolean {
    const persistentId = parseOutgoingId(id);
    if (!persistentId) return false;
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: PENDING_VALUE,
        attempt_count: 0,
        next_attempt_at: null,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, persistentId),
          eq(outgoingCommands.status, DELIVERY_UNKNOWN_VALUE),
        ),
      )
      .run();
    if (result.changes > 0) this.notifyChange();
    return result.changes > 0;
  }

  // True once the command was given up without reaching the chat.
  isUndelivered(id: SchedulerId): boolean {
    const persistentId = parseOutgoingId(id);
    if (!persistentId) return false;
    const row = this.db
      .select({ status: outgoingCommands.status })
      .from(outgoingCommands)
      .where(eq(outgoingCommands.id, persistentId))
      .get();
    return row !== undefined && UNDELIVERED_STATUSES.has(row.status);
  }

  processSentOutcomes(limit = DEFAULT_PROCESSING_BATCH_SIZE): number {
    const rows = this.db
      .select()
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, SENT_VALUE),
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

  // Without a player, the main player's view.
  inspect(playerId?: string): SchedulerInspection {
    const owner = playerId ?? this.players.findMain()?.id ?? null;
    return createSchedulerInspection(this, owner);
  }

  listLane(
    lane: SchedulerLane,
    playerId?: string | null,
  ): OutgoingCommandRow[] {
    return this.db
      .select()
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.lane, lane),
          eq(outgoingCommands.status, PENDING_VALUE),
          playerId === undefined ? undefined : this.ownedBy(playerId),
        ),
      )
      .orderBy(asc(outgoingCommands.queue_position), asc(outgoingCommands.id))
      .all();
  }

  // An occurrence is enqueued once; repeats return the existing command.
  private findOccurrence(message: ResolvedMessage): number | null {
    if (!message.originOccurrenceId) return null;
    return (
      this.db
        .select({ id: outgoingCommands.id })
        .from(outgoingCommands)
        .where(
          eq(outgoingCommands.origin_occurrence_id, message.originOccurrenceId),
        )
        .limit(1)
        .get()?.id ?? null
    );
  }

  // Each pass either claims the candidate or moves it out of `pending`, so
  // the next pass sees a different row.
  private claimFromLane(
    lane: SchedulerLane,
    playerId: string,
  ): ClaimedSchedulerMessage | null {
    for (let pass = 0; pass < MAXIMUM_CANDIDATES_PER_CLAIM; pass += 1) {
      const candidate = this.findCandidate(lane, playerId);
      if (!candidate) return null;
      if (!this.isConsecutiveDuplicate(candidate)) {
        const claimed = this.claim(candidate, playerId);
        if (claimed) return claimed;
        continue;
      }
      const filler = this.claimFillerBefore(candidate, playerId);
      if (filler) return filler;
      this.rejectDuplicate(candidate);
    }
    return null;
  }

  private claim(
    candidate: OutgoingCommandRow,
    playerId: string,
  ): ClaimedSchedulerMessage | null {
    const attempt = candidate.attempt_count + 1;
    const attemptAt = toIso(this.nowMs());
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: SENDING_VALUE,
        attempt_count: attempt,
        last_attempt_at: attemptAt,
        first_attempt_at: sql`coalesce(${outgoingCommands.first_attempt_at}, ${attemptAt})`,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, candidate.id),
          eq(outgoingCommands.status, PENDING_VALUE),
        ),
      )
      .run();
    if (result.changes === 0) return null;
    this.setState(lastAttemptKey(playerId), attemptAt);
    this.recordAttempt(candidate.id, attempt, CLAIMED_VALUE);
    if (candidate.lane === PROBE_VALUE) {
      this.logger.info('Claimed a probe', {
        id: commandId(candidate.id),
        playerId,
        message: candidate.message,
        notBefore: candidate.next_attempt_at,
        expiresAt: candidate.expires_at,
        claimedAt: attemptAt,
        pauses: this.pauses.list(playerId).map((pause) => pause.reason),
      });
    }
    return this.toClaimed(candidate, attempt);
  }

  private findRedelivery(playerId: string): OutgoingCommandRow | null {
    return (
      this.db
        .select()
        .from(outgoingCommands)
        .where(
          and(
            eq(outgoingCommands.status, REDELIVERING_VALUE),
            this.ownedBy(playerId),
          ),
        )
        .orderBy(asc(outgoingCommands.id))
        .limit(1)
        .get() ?? null
    );
  }

  // False once the row is given up: its window closed, a pause holds its
  // lane, or an earlier lane (such as a police answer) has work waiting.
  private keepsRedelivering(
    row: OutgoingCommandRow,
    lanes: SchedulerLane[],
    playerId: string,
  ): boolean {
    const lane = toLane(row.lane);
    if (!withinResendWindow(row, this.nowMs())) {
      return this.abandonRedelivery(row, RESEND_WINDOW_CLOSED_REASON);
    }
    if (!lanes.includes(lane)) {
      return this.abandonRedelivery(row, RESEND_PAUSED_VALUE);
    }
    const earlier = lanes.slice(0, lanes.indexOf(lane));
    if (earlier.some((other) => this.findCandidate(other, playerId))) {
      return this.abandonRedelivery(row, RESEND_YIELDED_VALUE);
    }
    return true;
  }

  private abandonRedelivery(row: OutgoingCommandRow, reason: string): false {
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: DELIVERY_UNKNOWN_VALUE,
        last_error: reason,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, row.id),
          eq(outgoingCommands.status, REDELIVERING_VALUE),
        ),
      )
      .run();
    if (result.changes > 0) {
      this.recordAttempt(
        row.id,
        row.attempt_count,
        DELIVERY_UNKNOWN_VALUE,
        reason,
      );
      this.notifyChange();
    }
    return false;
  }

  // The resend keeps its row and text and skips the duplicate guard: a filler
  // in between would hide whether the original landed.
  private claimResend(
    row: OutgoingCommandRow,
    playerId: string,
  ): ClaimedSchedulerMessage | null {
    const now = this.nowMs();
    if (row.next_attempt_at && Date.parse(row.next_attempt_at) > now) {
      return null;
    }
    const attempt = row.attempt_count + 1;
    const attemptAt = toIso(now);
    const result = this.db
      .update(outgoingCommands)
      .set({
        status: SENDING_VALUE,
        attempt_count: attempt,
        last_attempt_at: attemptAt,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.id, row.id),
          eq(outgoingCommands.status, REDELIVERING_VALUE),
        ),
      )
      .run();
    if (result.changes === 0) return null;
    this.setState(lastAttemptKey(playerId), attemptAt);
    this.recordAttempt(row.id, attempt, CLAIMED_VALUE);
    return { ...this.toClaimed(row, attempt), resend: true };
  }

  private mayResend(row: OutgoingCommandRow, attemptCount: number): boolean {
    return (
      row.delivery_mode === DeliveryMode.Ensure &&
      attemptCount <= MAX_RESENDS &&
      withinResendWindow(row, this.nowMs())
    );
  }

  private confirmSent(
    message: ClaimedSchedulerMessage,
    outcome: AttemptOutcome,
    detail?: string,
  ): void {
    const id = parseOutgoingId(message.id);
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
    const owner = message.playerId ?? this.players.findMain()?.id;
    if (owner) this.setState(lastSentKey(owner), now);
    this.recordAttempt(id, message.attemptCount, outcome, detail);
    this.notifyChange();
  }

  private rejectDuplicate(candidate: OutgoingCommandRow): void {
    this.db
      .update(outgoingCommands)
      .set({
        status: REJECTED_VALUE,
        rejection_reason: CONSECUTIVE_DUPLICATE_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingCommands.id, candidate.id))
      .run();
  }

  private findCandidate(
    lane: SchedulerLane,
    playerId: string,
  ): OutgoingCommandRow | null {
    const now = toIso(this.nowMs());
    return (
      this.db
        .select()
        .from(outgoingCommands)
        .where(
          and(
            eq(outgoingCommands.lane, lane),
            eq(outgoingCommands.status, PENDING_VALUE),
            this.ownedBy(playerId),
            or(
              isNull(outgoingCommands.next_attempt_at),
              lte(outgoingCommands.next_attempt_at, now),
            ),
            or(
              isNull(outgoingCommands.expires_at),
              gt(outgoingCommands.expires_at, now),
            ),
          ),
        )
        .orderBy(asc(outgoingCommands.queue_position), asc(outgoingCommands.id))
        .limit(1)
        .get() ?? null
    );
  }

  // Twitch drops a message identical to the previous one within 30 s. A
  // dispatcher command or a police answer keeps its place and a filler goes
  // out first instead.
  private claimFillerBefore(
    candidate: OutgoingCommandRow,
    playerId: string,
  ): ClaimedSchedulerMessage | null {
    const occurrenceId = toFillerOccurrenceId(candidate);
    if (!occurrenceId) return null;
    const attemptAt = toIso(this.nowMs());
    const filler = this.db
      .insert(outgoingCommands)
      .values({
        channel: candidate.channel,
        message: selectFillerCommand(),
        lane: candidate.lane,
        priority: candidate.priority,
        queue_position: candidate.queue_position,
        origin_occurrence_id: occurrenceId,
        player_id: candidate.player_id,
        status: SENDING_VALUE,
        attempt_count: 1,
        last_attempt_at: attemptAt,
      })
      .onConflictDoNothing()
      .returning()
      .get();
    if (!filler) return null;
    this.setState(lastAttemptKey(playerId), attemptAt);
    this.recordAttempt(filler.id, 1, CLAIMED_VALUE);
    return this.toClaimed(filler, 1);
  }

  // Rows a player's account sends. Older rows without a player belong to the
  // main player.
  private ownedBy(playerId: string | null): SQL | undefined {
    const mainId = this.players.findMain()?.id ?? null;
    const owner = playerId ?? mainId;
    if (owner === null) return isNull(outgoingCommands.player_id);
    if (owner !== mainId) return eq(outgoingCommands.player_id, owner);
    return or(
      isNull(outgoingCommands.player_id),
      eq(outgoingCommands.player_id, owner),
    );
  }

  private isConsecutiveDuplicate(candidate: OutgoingCommandRow): boolean {
    const last = this.db
      .select({
        message: outgoingCommands.message,
        sentAt: outgoingCommands.sent_at,
      })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, SENT_VALUE),
          this.ownedBy(candidate.player_id),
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
      id: commandId(row.id),
      channel: row.channel,
      message: row.message,
      skipCommandSending: row.skip_command_sending === 1,
      source: toLane(row.lane),
      attemptCount,
      originOccurrenceId: row.origin_occurrence_id ?? undefined,
      executionId: row.execution_id ?? undefined,
      playerId: row.player_id ?? undefined,
    };
  }

  private recordAttempt(
    id: number,
    attempt: number,
    outcome: AttemptOutcome,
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

  private getState(key: string): string | null {
    const row = this.db
      .select({ value: messageSchedulerState.value })
      .from(messageSchedulerState)
      .where(eq(messageSchedulerState.key, key))
      .limit(1)
      .get();
    return row?.value ?? null;
  }

  // Zero when the key is missing or unreadable.
  private getStateMs(key: string): number {
    const parsed = Date.parse(this.getState(key) ?? '');
    return Number.isFinite(parsed) ? parsed : 0;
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
