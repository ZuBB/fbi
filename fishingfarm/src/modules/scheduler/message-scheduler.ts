import type { AppDatabase } from '../../infra/db/client.js';
import { runtimeConfig, type LoggerInstance } from '../../shared/index.js';

export type OrdinalPriority = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type SchedulerId = string;

export type SchedulerMessageInput =
  | string
  | {
      channel?: string;
      message: string;
      skipCommandSending?: boolean;
      originOccurrenceId?: string;
      originSeriesId?: string;
    };

export type TimedSchedule =
  | { type: 'once'; at: Date }
  | { type: 'series'; everySeconds: number; startAt?: Date; endAt?: Date };

export type TimedMessageOptions =
  | { id?: string; schedule: Extract<TimedSchedule, { type: 'once' }> }
  | { id: string; schedule: Extract<TimedSchedule, { type: 'series' }> };

export type ReconsiderContext = {
  reason: 'urgent-took-opportunity' | 'maintenance' | 'ban' | 'restart' | 'runtime-delay';
  occurrenceId: string;
  seriesId?: string;
  scheduledAt: Date;
  reconsideredAt: Date;
  blockedUntil?: Date;
};

export type ReconsiderHandler = (context: ReconsiderContext) => void | Promise<void>;

type ResolvedMessage = {
  channel: string;
  message: string;
  skipCommandSending: boolean;
  originOccurrenceId?: string;
  originSeriesId?: string;
};

type TimedDefinition = {
  id: string;
  message: ResolvedMessage;
  schedule: TimedSchedule;
  reconsider: ReconsiderHandler;
  createdSequence: number;
  nextAtMs: number;
  occurrenceNumber: number;
};

type DurableRow = {
  id: number;
  backend: 'urgent' | 'ordinal';
  channel: string;
  message: string;
  skip_command_sending: number;
  priority: number;
  queue_position: number;
  origin_occurrence_id: string | null;
  origin_series_id: string | null;
  status: string;
  attempt_count: number;
  next_attempt_at: string | null;
};

export type ClaimedSchedulerMessage = {
  id: SchedulerId;
  channel: string;
  message: string;
  skipCommandSending: boolean;
  source: 'urgent' | 'timed' | 'ordinal';
  attemptCount: number;
  originOccurrenceId?: string;
  originSeriesId?: string;
};

export type RemoveResult = 'removed' | 'conflict' | 'not-found';

export type SchedulerInspectionEntry = {
  id: SchedulerId;
  backend: 'urgent' | 'timed' | 'ordinal';
  message: string;
  position: number;
  priority?: number;
  scheduledAt?: Date;
  eligibleAt?: Date;
  originOccurrenceId?: string;
  originSeriesId?: string;
  blockedBy: string[];
};

export type SchedulerInspection = {
  inspectedAt: Date;
  paused: Array<{ reason: string; until: Date | null }>;
  throttle: {
    remainingMs: number;
    nextAttemptAt: Date;
  };
  nextCandidate: SchedulerInspectionEntry | null;
  urgent: SchedulerInspectionEntry[];
  timed: SchedulerInspectionEntry[];
  ordinal: SchedulerInspectionEntry[];
};

const OUTGOING_ID_PREFIX = 'out:';
const DEFAULT_PRIORITY: OrdinalPriority = 5;
const MIN_SEND_INTERVAL_MS = 2_000;
const CONSECUTIVE_DUPLICATE_INTERVAL_MS = 30_000;
const RECONSIDERATION_HORIZON_MS = 15 * 60 * 1_000;

const toIso = (timeMs: number): string => new Date(timeMs).toISOString();
const parseOutgoingId = (id: SchedulerId): number | null => {
  if (!id.startsWith(OUTGOING_ID_PREFIX)) {
    return null;
  }

  const value = Number(id.slice(OUTGOING_ID_PREFIX.length));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};

const resolveMessage = (input: SchedulerMessageInput): ResolvedMessage => {
  if (typeof input === 'string') {
    return {
      channel: runtimeConfig.chatter.channelUsername,
      message: input,
      skipCommandSending: false,
    };
  }

  return {
    channel: input.channel ?? runtimeConfig.chatter.channelUsername,
    message: input.message,
    skipCommandSending: input.skipCommandSending === true,
    originOccurrenceId: input.originOccurrenceId,
    originSeriesId: input.originSeriesId,
  };
};

function validatePriority(priority: number): asserts priority is OrdinalPriority {
  if (!Number.isInteger(priority) || priority < 0 || priority > 9) {
    throw new Error('Ordinal priority must be an integer from 0 through 9.');
  }
}

const validateDate = (date: Date, label: string): void => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error(`${label} must be a valid Date.`);
  }
};

export class MessageScheduler {
  private readonly timedDefinitions = new Map<string, TimedDefinition>();
  private readonly pausedReasons = new Map<string, number | null>();
  private readonly changeListeners = new Set<() => void>();
  private readonly sentListeners = new Set<(message: ClaimedSchedulerMessage) => void>();
  private nextTimedSequence = 1;

  readonly urgent = {
    prependMessageToHead: (message: SchedulerMessageInput): string =>
      this.enqueueDurable('urgent', message, DEFAULT_PRIORITY, 'head'),
    appendMessage: (message: SchedulerMessageInput): string =>
      this.enqueueDurable('urgent', message, DEFAULT_PRIORITY, 'tail'),
    list: (): DurableRow[] => this.listDurable('urgent'),
  };

  readonly ordinal = {
    appendMessage: (
      message: SchedulerMessageInput,
      priority: OrdinalPriority = DEFAULT_PRIORITY,
    ): string => {
      validatePriority(priority);
      return this.enqueueDurable('ordinal', message, priority, 'tail');
    },
    reprioritize: (id: SchedulerId, priority: OrdinalPriority): boolean =>
      this.reprioritize(id, priority),
    list: (): DurableRow[] => this.listDurable('ordinal'),
  };

  readonly timed = {
    scheduleMessage: (
      message: SchedulerMessageInput,
      options: TimedMessageOptions,
      reconsider: ReconsiderHandler,
    ): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; } => this.scheduleTimedMessage(message, options, reconsider),
    scheduleMessageAfterSeconds: (
      message: SchedulerMessageInput,
      seconds: number,
      reconsider: ReconsiderHandler,
    ): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; } => {
      if (!Number.isInteger(seconds) || seconds < 0) {
        throw new Error('Timed schedule delay must be a non-negative integer number of seconds.');
      }
      return this.scheduleTimedMessage(
        message,
        { schedule: { type: 'once', at: new Date(this.nowMs() + seconds * 1_000) } },
        reconsider,
      );
    },
    reschedule: (id: SchedulerId, schedule: TimedSchedule): boolean => this.reschedule(id, schedule),
    cancelSeries: (seriesId: SchedulerId): RemoveResult => this.cancelSeries(seriesId),
    cancelSeriesByOccurrenceId: (occurrenceId: SchedulerId): RemoveResult =>
      this.cancelSeriesByOccurrenceId(occurrenceId),
    list: (): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; }[] => this.listTimed(),
  };

  constructor(
    private readonly db: AppDatabase,
    private readonly logger: LoggerInstance,
    private readonly nowMs: () => number = Date.now,
  ) {
    this.db.$client.run(`
      UPDATE outgoing_messages
      SET status = 'pending', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'sending'
    `);
    const banUntil = this.getState('ban_until');
    if (banUntil) {
      const deadlineMs = Date.parse(banUntil);
      if (Number.isFinite(deadlineMs) && deadlineMs > this.nowMs()) {
        this.pausedReasons.set('ban', deadlineMs);
      } else {
        this.deleteState('ban_until');
      }
    }
  }

  onChange(listener: () => void): () => boolean {
    this.changeListeners.add(listener);
    return (): boolean => this.changeListeners.delete(listener);
  }

  onSent(listener: (message: ClaimedSchedulerMessage) => void): () => boolean {
    this.sentListeners.add(listener);
    return (): boolean => this.sentListeners.delete(listener);
  }

  private notifyChange(): void {
    for (const listener of this.changeListeners) {
      listener();
    }
  }

  private enqueueDurable(
    backend: 'urgent' | 'ordinal',
    input: SchedulerMessageInput,
    priority: OrdinalPriority,
    position: 'head' | 'tail',
  ): string {
    const message = resolveMessage(input);
    const status = message.skipCommandSending ? 'skipped' : 'pending';
    const aggregate = this.db.$client
      .query<{ min_position: number | null; max_position: number | null }, [string]>(`
        SELECT min(queue_position) AS min_position, max(queue_position) AS max_position
        FROM outgoing_messages
        WHERE backend = ?1 AND status = 'pending'
      `)
      .get(backend);
    const queuePosition = position === 'head'
      ? (aggregate?.min_position ?? 0) - 1
      : (aggregate?.max_position ?? 0) + 1;
    const result = this.db.$client
      .query<{ id: number }, [string, string, number, string, number, number, string | null, string | null]>(`
        INSERT INTO outgoing_messages (
          channel, message, skip_command_sending, backend, priority, queue_position,
          origin_occurrence_id, origin_series_id, status
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '${status}')
        RETURNING id
      `)
      .get(
        message.channel,
        message.message,
        message.skipCommandSending ? 1 : 0,
        backend,
        priority,
        queuePosition,
        message.originOccurrenceId ?? null,
        message.originSeriesId ?? null,
      );

    if (!result) {
      throw new Error('Failed to persist outgoing scheduler message.');
    }

    this.notifyChange();
    return `${OUTGOING_ID_PREFIX}${result.id}`;
  }

  private listDurable(backend: 'urgent' | 'ordinal'): DurableRow[] {
    const ordering = backend === 'urgent'
      ? 'queue_position ASC'
      : 'priority ASC, queue_position ASC';
    return this.db.$client
      .query<DurableRow, [string]>(`
        SELECT * FROM outgoing_messages
        WHERE backend = ?1 AND status = 'pending'
        ORDER BY ${ordering}
      `)
      .all(backend);
  }

  private validateTimedSchedule(id: string, schedule: TimedSchedule): void {
    if (schedule.type === 'once') {
      validateDate(schedule.at, 'Timed schedule date');
      return;
    }

    if (!Number.isInteger(schedule.everySeconds) || schedule.everySeconds < 1) {
      throw new Error('Series everySeconds must be an integer of at least 1.');
    }
    if (schedule.startAt) validateDate(schedule.startAt, 'Series startAt');
    if (schedule.endAt) validateDate(schedule.endAt, 'Series endAt');
    if (this.isSeriesCancelled(id)) {
      throw new Error(`Timed series ${id} was permanently cancelled.`);
    }
  }

  private scheduleTimedMessage(
    input: SchedulerMessageInput,
    options: TimedMessageOptions,
    reconsider: ReconsiderHandler,
  ): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; } {
    const schedule = options.schedule;
    const id = options.id ?? `timed:${crypto.randomUUID()}`;
    if (id.startsWith(OUTGOING_ID_PREFIX) || id.startsWith('occ:')) {
      throw new Error('Timed schedule ID uses a reserved scheduler prefix.');
    }

    this.validateTimedSchedule(id, schedule);

    const existing = this.timedDefinitions.get(id);
    if (existing) {
      return this.snapshotTimed(existing);
    }

    const intervalMs = schedule.type === 'series' ? schedule.everySeconds * 1_000 : null;
    const cursor = schedule.type === 'series' ? this.getSeriesCursor(id) : null;
    const startAtMs = schedule.type === 'once'
      ? schedule.at.getTime()
      : schedule.startAt?.getTime() ?? this.nowMs() + intervalMs!;
    const nextAtMs = cursor === null ? startAtMs : cursor + intervalMs!;
    const definition: TimedDefinition = {
      id,
      message: resolveMessage(input),
      schedule,
      reconsider,
      createdSequence: this.nextTimedSequence++,
      nextAtMs,
      occurrenceNumber: 0,
    };

    this.timedDefinitions.set(id, definition);
    this.notifyChange();
    return this.snapshotTimed(definition);
  }

  private snapshotTimed(definition: TimedDefinition): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; } {
    return {
      id: definition.id,
      message: definition.message,
      schedule: definition.schedule,
      nextAt: new Date(definition.nextAtMs),
      occurrenceId: this.occurrenceId(definition),
    };
  }

  private listTimed(): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; }[] {
    return [...this.timedDefinitions.values()]
      .toSorted((a, b): number => a.nextAtMs - b.nextAtMs || a.createdSequence - b.createdSequence)
      .map((definition): { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; } => this.snapshotTimed(definition));
  }

  private reschedule(id: SchedulerId, schedule: TimedSchedule): boolean {
    const definition = this.timedDefinitions.get(id);
    if (!definition) return false;
    if (schedule.type === 'once') validateDate(schedule.at, 'Timed schedule date');
    if (schedule.type === 'series' && (!Number.isInteger(schedule.everySeconds) || schedule.everySeconds < 1)) {
      throw new Error('Series everySeconds must be an integer of at least 1.');
    }
    definition.schedule = schedule;
    definition.nextAtMs = schedule.type === 'once'
      ? schedule.at.getTime()
      : schedule.startAt?.getTime() ?? this.nowMs() + schedule.everySeconds * 1_000;
    definition.occurrenceNumber = 0;
    if (schedule.type === 'series') {
      this.db.$client.query<unknown, [string]>(`
        UPDATE timed_series_state
        SET last_processed_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE series_id = ?1 AND cancelled_at IS NULL
      `).run(id);
    }
    this.notifyChange();
    return true;
  }

  private occurrenceId(definition: TimedDefinition): string {
    return `occ:${definition.id}:${definition.nextAtMs}`;
  }

  private seriesIdFromOccurrence(occurrenceId: string): string | null {
    if (!occurrenceId.startsWith('occ:')) return null;
    const lastSeparator = occurrenceId.lastIndexOf(':');
    return lastSeparator > 4 ? occurrenceId.slice(4, lastSeparator) : null;
  }

  private isSeriesCancelled(id: string): boolean {
    const row = this.db.$client
      .query<{ cancelled_at: string | null }, [string]>(`
        SELECT cancelled_at FROM timed_series_state WHERE series_id = ?1
      `)
      .get(id);
    return row?.cancelled_at != null;
  }

  private getSeriesCursor(id: string): number | null {
    const value = this.db.$client
      .query<{ last_processed_at: string | null }, [string]>(`
        SELECT last_processed_at FROM timed_series_state WHERE series_id = ?1
      `)
      .get(id)?.last_processed_at;
    if (!value) return null;
    const timeMs = Date.parse(value);
    return Number.isFinite(timeMs) ? timeMs : null;
  }

  private setSeriesCursor(id: string, timeMs: number): void {
    this.db.$client.query<unknown, [string, string]>(`
      INSERT INTO timed_series_state (series_id, last_processed_at, updated_at)
      VALUES (?1, ?2, CURRENT_TIMESTAMP)
      ON CONFLICT(series_id) DO UPDATE SET
        last_processed_at = excluded.last_processed_at,
        updated_at = CURRENT_TIMESTAMP
    `).run(id, toIso(timeMs));
  }

  private cancelSeries(seriesId: string): RemoveResult {
    const definition = this.timedDefinitions.get(seriesId);
    const persisted = this.db.$client
      .query<{ series_id: string }, [string]>(`
        SELECT series_id FROM timed_series_state WHERE series_id = ?1
        UNION ALL
        SELECT origin_series_id AS series_id FROM outgoing_messages
        WHERE origin_series_id = ?1 LIMIT 1
      `)
      .get(seriesId);
    if (!definition && !persisted) return 'not-found';
    const now = toIso(this.nowMs());
    this.db.$client.transaction((): void => {
      this.db.$client.query<unknown, [string, string]>(`
        INSERT INTO timed_series_state (series_id, cancelled_at, updated_at)
        VALUES (?1, ?2, CURRENT_TIMESTAMP)
        ON CONFLICT(series_id) DO UPDATE SET
          cancelled_at = excluded.cancelled_at,
          last_processed_at = NULL,
          updated_at = CURRENT_TIMESTAMP
      `).run(seriesId, now);
      this.db.$client.query<unknown, [string]>(`
        UPDATE outgoing_messages
        SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
        WHERE origin_series_id = ?1 AND status = 'pending'
      `).run(seriesId);
    })();
    this.timedDefinitions.delete(seriesId);
    this.notifyChange();
    return 'removed';
  }

  private cancelSeriesByOccurrenceId(occurrenceId: string): RemoveResult {
    const row = this.db.$client
      .query<{ origin_series_id: string | null }, [string]>(`
        SELECT origin_series_id FROM outgoing_messages WHERE origin_occurrence_id = ?1 LIMIT 1
      `)
      .get(occurrenceId);
    const seriesId = row?.origin_series_id ?? this.seriesIdFromOccurrence(occurrenceId);
    return seriesId ? this.cancelSeries(seriesId) : 'not-found';
  }

  async remove(id: SchedulerId): Promise<RemoveResult> {
    const outgoingId = parseOutgoingId(id);
    if (outgoingId) {
      const result = this.db.$client.query<unknown, [number]>(`
        UPDATE outgoing_messages
        SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?1 AND status = 'pending'
      `).run(outgoingId);
      this.notifyChange();
      return result.changes > 0 ? 'removed' : 'conflict';
    }
    if (id.startsWith('occ:')) {
      const seriesId = this.seriesIdFromOccurrence(id);
      const definition = seriesId ? this.timedDefinitions.get(seriesId) : undefined;
      if (!definition || this.occurrenceId(definition) !== id) return 'not-found';
      this.advanceTimed(definition);
      return 'removed';
    }
    if (this.timedDefinitions.has(id)) {
      const definition = this.timedDefinitions.get(id)!;
      if (definition.schedule.type === 'series') return this.cancelSeries(id);
      this.timedDefinitions.delete(id);
      this.notifyChange();
      return 'removed';
    }
    return 'not-found';
  }

  private reprioritize(id: SchedulerId, priority: OrdinalPriority): boolean {
    validatePriority(priority);
    const outgoingId = parseOutgoingId(id);
    if (!outgoingId) return false;
    const result = this.db.$client.query<unknown, [number, number]>(`
      UPDATE outgoing_messages SET priority = ?2, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND backend = 'ordinal' AND status = 'pending'
    `).run(outgoingId, priority);
    this.notifyChange();
    return result.changes > 0;
  }

  pause(reason: string): void {
    this.pausedReasons.set(reason, null);
    this.notifyChange();
  }

  async pauseUntil(reason: string, until: Date): Promise<void> {
    validateDate(until, 'Pause deadline');
    this.pausedReasons.set(reason, until.getTime());
    if (reason === 'ban') this.setState('ban_until', until.toISOString());
    if (reason === 'ban') await this.reconsiderAll('ban', until.getTime());
    this.notifyChange();
  }

  async resume(reason: string): Promise<void> {
    const blockedUntil = this.pausedReasons.get(reason);
    await this.reconsiderDue(reason === 'maintenance' ? 'maintenance' : 'ban', blockedUntil ?? undefined);
    this.pausedReasons.delete(reason);
    if (reason === 'ban') this.deleteState('ban_until');
    this.notifyChange();
  }

  getPauseState(): { reason: string; until: Date | null; }[] {
    return [...this.pausedReasons.entries()].map(([reason, deadline]): { reason: string; until: Date | null; } => ({
      reason,
      until: deadline === null ? null : new Date(deadline),
    }));
  }

  private async resumeExpiredPauses(): Promise<void> {
    const now = this.nowMs();
    for (const [reason, deadline] of this.pausedReasons) {
      if (deadline !== null && deadline <= now) {
        await this.reconsiderDue(reason === 'ban' ? 'ban' : 'runtime-delay', deadline);
        this.pausedReasons.delete(reason);
        if (reason === 'ban') this.deleteState('ban_until');
      }
    }
  }

  private isPaused(): boolean {
    return this.pausedReasons.size > 0;
  }

  async claimNext(): Promise<ClaimedSchedulerMessage | null> {
    await this.resumeExpiredPauses();
    if (this.isPaused()) return null;
    const now = this.nowMs();
    await this.processOlderMissed(now);
    let due = this.getDueTimed(now);
    while (due?.message.skipCommandSending) {
      this.recordSkippedTimed(due);
      due = this.getDueTimed(now);
    }
    let urgent = this.findDurableCandidate('urgent', now);
    if (urgent && due) {
      await this.reconsiderTimed(due, 'urgent-took-opportunity');
      due = this.getDueTimed(now);
      urgent = this.findDurableCandidate('urgent', now);
    }

    for (let guard = 0; guard < 100; guard += 1) {
      const candidate = urgent
        ? this.claimDurable(urgent)
        : due
          ? this.claimTimed(due)
          : this.claimDurable(this.findDurableCandidate('ordinal', now));
      if (!candidate) return null;
      if (!this.isConsecutiveDuplicate(candidate.message)) return candidate;
      this.rejectClaim(candidate, 'consecutive_duplicate');
      urgent = this.findDurableCandidate('urgent', now);
      due = this.getDueTimed(now);
    }
    throw new Error('Scheduler duplicate rejection guard exceeded.');
  }

  millisecondsUntilNextAttempt(): number {
    const lastAttemptAt = this.getState('last_attempt_at');
    if (!lastAttemptAt) return 0;
    const parsed = Date.parse(lastAttemptAt);
    return Number.isFinite(parsed)
      ? Math.max(0, parsed + MIN_SEND_INTERVAL_MS - this.nowMs())
      : 0;
  }

  nextTimedDelayMs(): number | null {
    const next = this.listTimed()[0]?.nextAt.getTime();
    return next === undefined ? null : Math.max(0, next - this.nowMs());
  }

  private getDueTimed(now: number): TimedDefinition {
    return [...this.timedDefinitions.values()]
      .filter((definition): boolean => definition.nextAtMs <= now)
      .toSorted((a, b): number => a.nextAtMs - b.nextAtMs || a.createdSequence - b.createdSequence)[0] ?? null;
  }

  private async processOlderMissed(now: number): Promise<void> {
    const definitions = [...this.timedDefinitions.values()];
    for (const definition of definitions) {
      if (definition.schedule.type !== 'series') continue;
      const intervalMs = definition.schedule.everySeconds * 1_000;
      while (definition.nextAtMs + intervalMs <= now) {
        if (definition.nextAtMs >= now - RECONSIDERATION_HORIZON_MS) {
          await this.reconsiderTimed(definition, 'runtime-delay');
        } else {
          this.logger.info('Omitted stale timed occurrence', {
            seriesId: definition.id,
            scheduledAt: toIso(definition.nextAtMs),
          });
          this.advanceTimed(definition);
        }
      }
    }
  }

  private async reconsiderDue(reason: ReconsiderContext['reason'], blockedUntil?: number): Promise<void> {
    const now = this.nowMs();
    while (true) {
      const definition = this.getDueTimed(now);
      if (!definition) break;
      if (definition.nextAtMs < now - RECONSIDERATION_HORIZON_MS) {
        this.logger.info('Omitted stale timed occurrence', {
          scheduleId: definition.id,
          scheduledAt: toIso(definition.nextAtMs),
          reason,
        });
        this.advanceTimed(definition);
        continue;
      }
      await this.reconsiderTimed(definition, reason, blockedUntil);
    }
  }

  private async reconsiderAll(reason: ReconsiderContext['reason'], blockedUntil?: number): Promise<void> {
    const definitions = [...this.timedDefinitions.values()]
      .toSorted((a, b): number => a.nextAtMs - b.nextAtMs || a.createdSequence - b.createdSequence);
    for (const definition of definitions) {
      await this.reconsiderTimed(definition, reason, blockedUntil);
    }
  }

  private async reconsiderTimed(
    definition: TimedDefinition,
    reason: ReconsiderContext['reason'],
    blockedUntil?: number,
  ): Promise<void> {
    const scheduledAtMs = definition.nextAtMs;
    const occurrenceId = this.occurrenceId(definition);
    await definition.reconsider({
      reason,
      occurrenceId,
      seriesId: definition.schedule.type === 'series' ? definition.id : undefined,
      scheduledAt: new Date(scheduledAtMs),
      reconsideredAt: new Date(this.nowMs()),
      blockedUntil: blockedUntil === undefined || blockedUntil === null
        ? undefined
        : new Date(blockedUntil),
    });
    if (this.timedDefinitions.get(definition.id) === definition && definition.nextAtMs === scheduledAtMs) {
      this.advanceTimed(definition);
    }
  }

  private findDurableCandidate(backend: 'urgent' | 'ordinal', now: number): DurableRow | null {
    const ordering = backend === 'urgent'
      ? 'queue_position ASC'
      : 'priority ASC, queue_position ASC';
    return this.db.$client.query<DurableRow, [string, string]>(`
      SELECT * FROM outgoing_messages
      WHERE backend = ?1 AND status = 'pending'
        AND (next_attempt_at IS NULL OR next_attempt_at <= ?2)
      ORDER BY ${ordering}
      LIMIT 1
    `).get(backend, toIso(now)) ?? null;
  }

  private claimDurable(row: DurableRow | null): ClaimedSchedulerMessage | null {
    if (!row) return null;
    const result = this.db.$client.query<unknown, [number, string]>(`
      UPDATE outgoing_messages
      SET status = 'sending', attempt_count = attempt_count + 1,
          last_attempt_at = ?2, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'pending'
    `).run(row.id, toIso(this.nowMs()));
    if (result.changes === 0) return null;
    this.recordAttempt();
    return {
      id: `${OUTGOING_ID_PREFIX}${row.id}`,
      channel: row.channel,
      message: row.message,
      skipCommandSending: row.skip_command_sending === 1,
      source: row.backend,
      attemptCount: row.attempt_count + 1,
      originOccurrenceId: row.origin_occurrence_id ?? undefined,
      originSeriesId: row.origin_series_id ?? undefined,
    };
  }

  private claimTimed(definition: TimedDefinition): ClaimedSchedulerMessage {
    this.recordAttempt();
    return {
      id: this.occurrenceId(definition),
      channel: definition.message.channel,
      message: definition.message.message,
      skipCommandSending: definition.message.skipCommandSending,
      source: 'timed',
      attemptCount: 1,
      originOccurrenceId: this.occurrenceId(definition),
      originSeriesId: definition.id,
    };
  }

  private recordAttempt(): void {
    this.setState('last_attempt_at', toIso(this.nowMs()));
  }

  private recordSkippedTimed(definition: TimedDefinition): void {
    const occurrenceId = this.occurrenceId(definition);
    this.db.$client.query<unknown, [string, string, string, string]>(`
      INSERT INTO outgoing_messages (
        channel, message, skip_command_sending, backend, priority, queue_position,
        origin_occurrence_id, origin_series_id, status
      ) VALUES (?1, ?2, 1, 'ordinal', 5, 0, ?3, ?4, 'skipped')
    `).run(definition.message.channel, definition.message.message, occurrenceId, definition.id);
    this.advanceTimed(definition);
  }

  private isConsecutiveDuplicate(message: string): boolean {
    const last = this.db.$client.query<{ message: string; sent_at: string }, []>(`
      SELECT message, sent_at FROM outgoing_messages
      WHERE status = 'sent'
      ORDER BY sent_at DESC, id DESC LIMIT 1
    `).get();
    if (last?.message !== message) return false;
    const sentAtMs = Date.parse(last.sent_at);
    return Number.isFinite(sentAtMs)
      && this.nowMs() - sentAtMs < CONSECUTIVE_DUPLICATE_INTERVAL_MS;
  }

  private rejectClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const outgoingId = parseOutgoingId(message.id);
    if (outgoingId) {
      this.db.$client.query<unknown, [number, string]>(`
        UPDATE outgoing_messages SET status = 'rejected', rejection_reason = ?2,
          updated_at = CURRENT_TIMESTAMP WHERE id = ?1
      `).run(outgoingId, reason);
    } else {
      const seriesId = message.originSeriesId;
      const definition = seriesId
        ? this.timedDefinitions.get(seriesId)
        : [...this.timedDefinitions.values()].find((value): boolean => this.occurrenceId(value) === message.id);
      if (definition) this.advanceTimed(definition);
    }
    this.logger.warn('Rejected outgoing scheduler message', { id: message.id, reason });
  }

  markSent(message: ClaimedSchedulerMessage): void {
    const outgoingId = parseOutgoingId(message.id);
    if (outgoingId) {
      this.db.$client.query<unknown, [number, string]>(`
        UPDATE outgoing_messages SET status = 'sent', sent_at = ?2,
          last_error = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?1
      `).run(outgoingId, toIso(this.nowMs()));
    } else {
      const definition = message.originSeriesId
        ? this.timedDefinitions.get(message.originSeriesId)
        : [...this.timedDefinitions.values()].find((value): boolean => this.occurrenceId(value) === message.id);
      if (definition) this.advanceTimed(definition);
      this.db.$client.query<unknown, [string, string, number, number, string | null, string | null, string]>(`
        INSERT INTO outgoing_messages (
          channel, message, skip_command_sending, backend, priority, queue_position,
          origin_occurrence_id, origin_series_id, status, attempt_count,
          last_attempt_at, sent_at
        ) VALUES (?1, ?2, 0, 'ordinal', 5, 0, ?5, ?6, 'sent', 1, ?7, ?7)
      `).run(
        message.channel,
        message.message,
        0,
        0,
        message.originOccurrenceId ?? null,
        message.originSeriesId ?? null,
        toIso(this.nowMs()),
      );
    }
    for (const listener of this.sentListeners) listener(message);
    this.notifyChange();
  }

  markFailed(message: ClaimedSchedulerMessage, error: string): void {
    const outgoingId = parseOutgoingId(message.id);
    if (outgoingId) {
      if (message.attemptCount >= 3) {
        this.db.$client.query<unknown, [number, string]>(`
          UPDATE outgoing_messages SET status = 'failed', last_error = ?2,
            updated_at = CURRENT_TIMESTAMP WHERE id = ?1
        `).run(outgoingId, error);
      } else {
        const backoffMs = message.attemptCount === 1 ? 1_000 : 2_000;
        this.db.$client.query<unknown, [number, string, string]>(`
          UPDATE outgoing_messages SET status = 'pending', last_error = ?2,
            next_attempt_at = ?3, updated_at = CURRENT_TIMESTAMP WHERE id = ?1
        `).run(outgoingId, error, toIso(this.nowMs() + backoffMs));
      }
    } else {
      const definition = message.originSeriesId
        ? this.timedDefinitions.get(message.originSeriesId)
        : [...this.timedDefinitions.values()].find((value): boolean => this.occurrenceId(value) === message.id);
      if (definition) {
        const retryId = this.urgent.appendMessage({
          ...definition.message,
          originOccurrenceId: message.originOccurrenceId,
          originSeriesId: message.originSeriesId,
        });
        const retryRowId = parseOutgoingId(retryId);
        if (retryRowId) {
          this.db.$client.query<unknown, [number, string]>(`
            UPDATE outgoing_messages
            SET attempt_count = 1, next_attempt_at = ?2
            WHERE id = ?1
          `).run(retryRowId, toIso(this.nowMs() + 1_000));
        }
        this.advanceTimed(definition);
      }
    }
    this.notifyChange();
  }

  markDeliveryUnknown(message: ClaimedSchedulerMessage, error: string): void {
    const outgoingId = parseOutgoingId(message.id);
    if (outgoingId) {
      this.db.$client.query<unknown, [number, string]>(`
        UPDATE outgoing_messages SET status = 'delivery_unknown', last_error = ?2,
          updated_at = CURRENT_TIMESTAMP WHERE id = ?1 AND status = 'sending'
      `).run(outgoingId, error);
    } else {
      const definition = message.originSeriesId
        ? this.timedDefinitions.get(message.originSeriesId)
        : [...this.timedDefinitions.values()].find(
          (value): boolean => this.occurrenceId(value) === message.id,
        );
      this.db.$client.query<unknown, [string, string, string | null, string | null, string, string]>(`
        INSERT INTO outgoing_messages (
          channel, message, skip_command_sending, backend, priority, queue_position,
          origin_occurrence_id, origin_series_id, status, attempt_count,
          last_attempt_at, last_error
        ) VALUES (?1, ?2, 0, 'ordinal', 5, 0, ?3, ?4, 'delivery_unknown', 1, ?5, ?6)
      `).run(
        message.channel,
        message.message,
        message.originOccurrenceId ?? null,
        message.originSeriesId ?? null,
        toIso(this.nowMs()),
        error,
      );
      if (definition) this.advanceTimed(definition);
    }
    this.logger.warn('Outgoing message delivery is unknown', { id: message.id, error });
    this.notifyChange();
  }

  releaseClaim(message: ClaimedSchedulerMessage, reason: string): void {
    const outgoingId = parseOutgoingId(message.id);
    if (outgoingId) {
      this.db.$client.query<unknown, [number, string]>(`
        UPDATE outgoing_messages SET status = 'pending',
          attempt_count = MAX(0, attempt_count - 1), last_error = ?2,
          next_attempt_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?1 AND status = 'sending'
      `).run(outgoingId, reason);
    }
    this.notifyChange();
  }

  retryDeliveryUnknown(id: SchedulerId): boolean {
    const outgoingId = parseOutgoingId(id);
    if (!outgoingId) return false;
    const result = this.db.$client.query<unknown, [number]>(`
      UPDATE outgoing_messages SET status = 'pending', attempt_count = 0,
        next_attempt_at = NULL, last_error = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND status = 'delivery_unknown'
    `).run(outgoingId);
    if (result.changes > 0) this.notifyChange();
    return result.changes > 0;
  }

  private advanceTimed(definition: TimedDefinition): void {
    const processedAtMs = definition.nextAtMs;
    if (definition.schedule.type === 'once') {
      this.timedDefinitions.delete(definition.id);
    } else {
      this.setSeriesCursor(definition.id, processedAtMs);
      definition.occurrenceNumber += 1;
      definition.nextAtMs = processedAtMs + definition.schedule.everySeconds * 1_000;
      if (definition.schedule.endAt && definition.nextAtMs > definition.schedule.endAt.getTime()) {
        this.timedDefinitions.delete(definition.id);
      }
    }
    this.notifyChange();
  }

  list(): { urgent: DurableRow[]; timed: { id: string; message: ResolvedMessage; schedule: TimedSchedule; nextAt: Date; occurrenceId: string; }[]; ordinal: DurableRow[]; paused: { reason: string; until: Date | null; }[]; } {
    return {
      urgent: this.urgent.list(),
      timed: this.timed.list(),
      ordinal: this.ordinal.list(),
      paused: this.getPauseState(),
    };
  }

  inspect(): SchedulerInspection {
    const now = this.nowMs();
    const paused = this.getPauseState();
    const remainingMs = this.millisecondsUntilNextAttempt();
    const globallyBlocked = [
      ...(paused.length > 0 ? ['paused'] : []),
      ...(remainingMs > 0 ? ['throttled'] : []),
    ];
    const urgent = this.urgent.list().map((row, index): SchedulerInspectionEntry => this.inspectDurableRow(
      row,
      index,
      now,
      globallyBlocked,
    ));
    const timed = this.listTimed().map((entry, index): { id: string; backend: "timed"; message: string; position: number; scheduledAt: Date; eligibleAt: Date; originOccurrenceId: string; originSeriesId: string | undefined; blockedBy: string[]; } => ({
      id: entry.occurrenceId,
      backend: 'timed' as const,
      message: entry.message.message,
      position: index,
      scheduledAt: entry.nextAt,
      eligibleAt: entry.nextAt,
      originOccurrenceId: entry.occurrenceId,
      originSeriesId: entry.schedule.type === 'series' ? entry.id : undefined,
      blockedBy: [
        ...globallyBlocked,
        ...(entry.nextAt.getTime() > now ? ['not-due'] : []),
        ...(urgent.length > 0 && entry.nextAt.getTime() <= now ? ['urgent-precedence'] : []),
      ],
    }));
    const ordinal = this.ordinal.list().map((row, index): SchedulerInspectionEntry => this.inspectDurableRow(
      row,
      index,
      now,
      [
        ...globallyBlocked,
        ...(urgent.length > 0 ? ['urgent-precedence'] : []),
        ...(timed.some((entry): boolean => entry.scheduledAt.getTime() <= now)
          ? ['timed-precedence']
          : []),
      ],
    ));
    const dueTimed = timed.find((entry): boolean => !entry.blockedBy.includes('not-due'));
    let nextCandidate: SchedulerInspectionEntry | null = null;
    if (paused.length === 0 && remainingMs === 0) {
      nextCandidate = urgent.find((entry): boolean => entry.blockedBy.length === 0) ?? null;
      if (!nextCandidate && dueTimed?.blockedBy.length === 0) nextCandidate = dueTimed;
      if (!nextCandidate) {
        nextCandidate = ordinal.find((entry): boolean => entry.blockedBy.length === 0) ?? null;
      }
    }

    return {
      inspectedAt: new Date(now),
      paused,
      throttle: {
        remainingMs,
        nextAttemptAt: new Date(now + remainingMs),
      },
      nextCandidate,
      urgent,
      timed,
      ordinal,
    };
  }

  private inspectDurableRow(
    row: DurableRow,
    position: number,
    now: number,
    inheritedBlocks: string[],
  ): SchedulerInspectionEntry {
    const eligibleAtMs = row.next_attempt_at ? Date.parse(row.next_attempt_at) : now;
    return {
      id: `${OUTGOING_ID_PREFIX}${row.id}`,
      backend: row.backend,
      message: row.message,
      position,
      priority: row.backend === 'ordinal' ? row.priority : undefined,
      eligibleAt: Number.isFinite(eligibleAtMs) ? new Date(eligibleAtMs) : undefined,
      originOccurrenceId: row.origin_occurrence_id ?? undefined,
      originSeriesId: row.origin_series_id ?? undefined,
      blockedBy: [
        ...inheritedBlocks,
        ...(Number.isFinite(eligibleAtMs) && eligibleAtMs > now ? ['retry-backoff'] : []),
      ],
    };
  }

  private getState(key: string): string | null {
    return this.db.$client.query<{ value: string }, [string]>(`
      SELECT value FROM message_scheduler_state WHERE key = ?1
    `).get(key)?.value ?? null;
  }

  private setState(key: string, value: string): void {
    this.db.$client.query<unknown, [string, string]>(`
      INSERT INTO message_scheduler_state (key, value, updated_at)
      VALUES (?1, ?2, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `).run(key, value);
  }

  private deleteState(key: string): void {
    this.db.$client.query<unknown, [string]>('DELETE FROM message_scheduler_state WHERE key = ?1').run(key);
  }
}
