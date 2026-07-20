import type { AppDatabase } from '../../infra/db/client.js';
import type { Logger } from '../../shared/index.js';
import { OrdinalQueue } from './queues/ordinal-queue.js';
import { EmergencyQueue } from './queues/emergency-queue.js';
import { TimedQueue } from './queues/timed-queue.js';
import { UrgentQueue } from './queues/urgent-queue.js';
import { createInspection } from './scheduler-inspection.js';
import { SchedulerStore } from './scheduler-store.js';
import type {
  ClaimedSchedulerMessage, PauseState, RemoveResult, SchedulerId, SchedulerInspection,
} from './scheduler.types.js';
import { MIN_SEND_INTERVAL_MS, toIso, validateDate } from './scheduler.utils.js';

export class MessageScheduler {
  private readonly pausedReasons = new Map<string, number | null>();
  private readonly changeListeners = new Set<() => void>();
  private readonly sentListeners = new Set<(message: ClaimedSchedulerMessage) => void>();
  private readonly store: SchedulerStore;
  readonly urgent: UrgentQueue;
  readonly emergency: EmergencyQueue;
  readonly ordinal: OrdinalQueue;
  readonly timed: TimedQueue;

  constructor(
    db: AppDatabase,
    logger: Logger,
    private readonly nowMs: () => number = Date.now,
  ) {
    const changed = (): void => this.notifyChange();
    this.emergency = new EmergencyQueue(db, nowMs, changed);
    this.urgent = new UrgentQueue(db, changed);
    this.ordinal = new OrdinalQueue(db, changed);
    this.timed = new TimedQueue(db, logger, nowMs, changed);
    this.store = new SchedulerStore(
      db, this.timed, this.urgent, this.emergency, logger, nowMs, changed,
    );
    this.store.recoverClaims();
    this.restoreBanPause();
  }

  onChange(listener: () => void): () => boolean {
    this.changeListeners.add(listener);
    return (): boolean => this.changeListeners.delete(listener);
  }

  onSent(listener: (message: ClaimedSchedulerMessage) => void): () => boolean {
    this.sentListeners.add(listener);
    return (): boolean => this.sentListeners.delete(listener);
  }

  async remove(id: SchedulerId): Promise<RemoveResult> {
    const persistentResult = this.store.removePersistent(id);
    return persistentResult ?? this.timed.remove(id);
  }

  pause(reason: string): void {
    this.pausedReasons.set(reason, null);
    this.notifyChange();
  }

  async pauseUntil(reason: string, until: Date): Promise<void> {
    validateDate(until, 'Pause deadline');
    this.pausedReasons.set(reason, until.getTime());
    if (reason === 'ban') {
      this.store.setState('ban_until', until.toISOString());
      await this.timed.reconsiderAll('ban', until.getTime());
    }
    this.notifyChange();
  }

  async resume(reason: string): Promise<void> {
    const blockedUntil = this.pausedReasons.get(reason);
    const reconsiderReason = reason === 'maintenance' || reason === 'ban' ? reason : 'runtime-delay';
    await this.timed.reconsiderDue(reconsiderReason,
      blockedUntil ?? undefined);
    this.pausedReasons.delete(reason);
    if (reason === 'ban') this.store.deleteState('ban_until');
    this.notifyChange();
  }

  getPauseState(): PauseState[] {
    return [...this.pausedReasons].map(([reason, deadline]) => ({
      reason, until: deadline === null ? null : new Date(deadline),
    }));
  }

  async claimNext(): Promise<ClaimedSchedulerMessage | null> {
    await this.resumeExpiredPauses();
    const emergency = this.store.claimEmergency(this.emergency.findCandidate(this.nowMs()));
    if (emergency) return emergency;
    if (this.pausedReasons.size > 0) return null;
    const now = this.nowMs();
    await this.timed.processOlderMissed(now);
    let due = this.skipSuppressedTimed(this.timed.due(now));
    let urgent = this.urgent.findCandidate(now);
    if (urgent && due) {
      await this.timed.reconsider(due, 'urgent-took-opportunity');
      due = this.skipSuppressedTimed(this.timed.due(now));
      urgent = this.urgent.findCandidate(now);
    }
    return this.claimNonDuplicate(now, urgent, due);
  }

  millisecondsUntilNextAttempt(): number {
    const lastAttemptAt = this.store.getState('last_attempt_at');
    if (!lastAttemptAt) return 0;
    const parsed = Date.parse(lastAttemptAt);
    return Number.isFinite(parsed) ? Math.max(0, parsed + MIN_SEND_INTERVAL_MS - this.nowMs()) : 0;
  }

  nextTimedDelayMs(): number | null {
    const next = this.timed.list()[0]?.nextAt.getTime();
    return next === undefined ? null : Math.max(0, next - this.nowMs());
  }

  markSent(message: ClaimedSchedulerMessage): void {
    this.store.markSent(message);
    for (const listener of this.sentListeners) listener(message);
  }
  markFailed(message: ClaimedSchedulerMessage, error: string): void {
    this.store.markFailed(message, error);
  }
  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    this.store.markDeliveryUnknown(message, error);
  }
  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    this.store.releaseClaim(message, reason);
  }
  retryDeliveryUnknown(id: SchedulerId): boolean { return this.store.retryDeliveryUnknown(id); }

  list(): { emergency: ReturnType<EmergencyQueue['list']>; urgent: ReturnType<UrgentQueue['list']>;
    timed: ReturnType<TimedQueue['list']>;
    ordinal: ReturnType<OrdinalQueue['list']>; paused: PauseState[] } {
    return { emergency: this.emergency.list(), urgent: this.urgent.list(), timed: this.timed.list(),
      ordinal: this.ordinal.list(), paused: this.getPauseState() };
  }

  inspect(): SchedulerInspection {
    return createInspection({ now: this.nowMs(), paused: this.getPauseState(),
      emergencyRows: this.emergency.list(),
      remainingMs: this.millisecondsUntilNextAttempt(), urgentRows: this.urgent.list(),
      timedEntries: this.timed.list(), ordinalRows: this.ordinal.list() });
  }

  private notifyChange(): void { for (const listener of this.changeListeners) listener(); }

  private restoreBanPause(): void {
    const banUntil = this.store.getState('ban_until');
    if (!banUntil) return;
    const deadlineMs = Date.parse(banUntil);
    if (Number.isFinite(deadlineMs) && deadlineMs > this.nowMs()) this.pausedReasons.set('ban', deadlineMs);
    else this.store.deleteState('ban_until');
  }

  private async resumeExpiredPauses(): Promise<void> {
    const now = this.nowMs();
    for (const [reason, deadline] of this.pausedReasons) {
      if (deadline === null || deadline > now) continue;
      await this.timed.reconsiderDue(reason === 'ban' ? 'ban' : 'runtime-delay', deadline);
      this.pausedReasons.delete(reason);
      if (reason === 'ban') this.store.deleteState('ban_until');
    }
  }

  private skipSuppressedTimed(definition: ReturnType<TimedQueue['due']>): ReturnType<TimedQueue['due']> {
    let candidate = definition;
    while (candidate?.message.skipCommandSending) {
      this.store.recordSkippedTimed(candidate);
      candidate = this.timed.due(this.nowMs());
    }
    return candidate;
  }

  private claimNonDuplicate(now: number, urgent: ReturnType<UrgentQueue['findCandidate']>,
    due: ReturnType<TimedQueue['due']>): ClaimedSchedulerMessage | null {
    let urgentCandidate = urgent;
    let timedCandidate = due;
    for (let guard = 0; guard < 100; guard += 1) {
      const claimed = urgentCandidate ? this.store.claimPersistent(urgentCandidate)
        : timedCandidate ? this.store.claimTimed(timedCandidate)
          : this.store.claimPersistent(this.ordinal.findCandidate(now));
      if (!claimed || !this.store.isConsecutiveDuplicate(claimed.message)) return claimed;
      this.store.rejectClaim(claimed, 'consecutive_duplicate');
      urgentCandidate = this.urgent.findCandidate(now);
      timedCandidate = this.timed.due(now);
    }
    throw new Error(`Scheduler duplicate rejection guard exceeded at ${toIso(now)}.`);
  }
}

export type * from './scheduler.types.js';
