import type { AppDatabase } from '../../../infra/db/client.js';
import type { LoggerInstance } from '../../../shared/index.js';
import type {
  ReconsiderHandler, ReconsiderReason, RemoveResult, SchedulerId, SchedulerMessageInput,
  TimedDefinition, TimedEntry, TimedMessageOptions, TimedSchedule,
} from '../scheduler.types.js';
import {
  OUTGOING_ID_PREFIX, RECONSIDERATION_HORIZON_MS, resolveMessage, toIso, validateSchedule,
} from '../scheduler.utils.js';
import { TimedSeriesStore } from './timed-series-store.js';

export class TimedQueue {
  private readonly definitions = new Map<string, TimedDefinition>();
  private readonly store: TimedSeriesStore;
  private nextSequence = 1;

  constructor(
    db: AppDatabase,
    private readonly logger: LoggerInstance,
    private readonly nowMs: () => number,
    private readonly changed: () => void,
  ) { this.store = new TimedSeriesStore(db); }

  scheduleMessage(input: SchedulerMessageInput, options: TimedMessageOptions,
    reconsider: ReconsiderHandler): TimedEntry {
    const id = options.id ?? `timed:${crypto.randomUUID()}`;
    this.validateIdAndSchedule(id, options.schedule);
    const existing = this.definitions.get(id);
    if (existing) return this.snapshot(existing);
    const definition = this.createDefinition(id, input, options.schedule, reconsider);
    this.definitions.set(id, definition);
    this.changed();
    return this.snapshot(definition);
  }

  scheduleMessageAfterSeconds(input: SchedulerMessageInput, seconds: number,
    reconsider: ReconsiderHandler): TimedEntry {
    if (!Number.isInteger(seconds) || seconds < 0) {
      throw new Error('Timed schedule delay must be a non-negative integer number of seconds.');
    }
    return this.scheduleMessage(input, {
      schedule: { type: 'once', at: new Date(this.nowMs() + seconds * 1_000) },
    }, reconsider);
  }

  list(): TimedEntry[] {
    return [...this.definitions.values()].toSorted(this.compare).map((item) => this.snapshot(item));
  }

  reschedule(id: SchedulerId, schedule: TimedSchedule): boolean {
    const definition = this.definitions.get(id);
    if (!definition) return false;
    validateSchedule(schedule);
    definition.schedule = schedule;
    definition.nextAtMs = schedule.type === 'once' ? schedule.at.getTime()
      : schedule.startAt?.getTime() ?? this.nowMs() + schedule.everySeconds * 1_000;
    if (schedule.type === 'series') this.store.resetCursor(id);
    this.changed();
    return true;
  }

  cancelSeries(id: SchedulerId): RemoveResult {
    if (!this.definitions.has(id) && !this.store.exists(id)) return 'not-found';
    this.store.cancel(id, this.nowMs());
    this.definitions.delete(id);
    this.changed();
    return 'removed';
  }

  cancelSeriesByOccurrenceId(occurrenceId: SchedulerId): RemoveResult {
    const id = this.store.seriesForOccurrence(occurrenceId) ?? this.seriesIdFromOccurrence(occurrenceId);
    return id ? this.cancelSeries(id) : 'not-found';
  }

  remove(id: SchedulerId): RemoveResult {
    if (id.startsWith('occ:')) return this.removeOccurrence(id);
    const definition = this.definitions.get(id);
    if (!definition) return 'not-found';
    if (definition.schedule.type === 'series') return this.cancelSeries(id);
    this.definitions.delete(id);
    this.changed();
    return 'removed';
  }

  due(now: number): TimedDefinition | null {
    return [...this.definitions.values()].filter((item) => item.nextAtMs <= now)
      .toSorted(this.compare)[0] ?? null;
  }

  findForMessage(id: string, seriesId?: string): TimedDefinition | undefined {
    return seriesId ? this.definitions.get(seriesId)
      : [...this.definitions.values()].find((item) => this.occurrenceId(item) === id);
  }

  occurrenceId(definition: TimedDefinition): string {
    return `occ:${definition.id}:${definition.nextAtMs}`;
  }

  advance(definition: TimedDefinition): void {
    if (definition.schedule.type === 'once') this.definitions.delete(definition.id);
    else this.advanceSeries(definition);
    this.changed();
  }

  async processOlderMissed(now: number): Promise<void> {
    for (const definition of this.definitions.values()) {
      if (definition.schedule.type !== 'series') continue;
      const intervalMs = definition.schedule.everySeconds * 1_000;
      while (definition.nextAtMs + intervalMs <= now) await this.processMissed(definition, now);
    }
  }

  async reconsiderDue(reason: ReconsiderReason, blockedUntil?: number): Promise<void> {
    const now = this.nowMs();
    let definition = this.due(now);
    while (definition) {
      if (definition.nextAtMs < now - RECONSIDERATION_HORIZON_MS) this.omit(definition, reason);
      else await this.reconsider(definition, reason, blockedUntil);
      definition = this.due(now);
    }
  }

  async reconsiderAll(reason: ReconsiderReason, blockedUntil?: number): Promise<void> {
    for (const definition of [...this.definitions.values()].toSorted(this.compare)) {
      await this.reconsider(definition, reason, blockedUntil);
    }
  }

  async reconsider(definition: TimedDefinition, reason: ReconsiderReason,
    blockedUntil?: number): Promise<void> {
    const scheduledAtMs = definition.nextAtMs;
    await definition.reconsider({
      reason, occurrenceId: this.occurrenceId(definition),
      seriesId: definition.schedule.type === 'series' ? definition.id : undefined,
      scheduledAt: new Date(scheduledAtMs), reconsideredAt: new Date(this.nowMs()),
      blockedUntil: blockedUntil == null ? undefined : new Date(blockedUntil),
    });
    if (this.definitions.get(definition.id) === definition && definition.nextAtMs === scheduledAtMs) {
      this.advance(definition);
    }
  }

  private validateIdAndSchedule(id: string, schedule: TimedSchedule): void {
    if (id.startsWith(OUTGOING_ID_PREFIX) || id.startsWith('occ:')) {
      throw new Error('Timed schedule ID uses a reserved scheduler prefix.');
    }
    validateSchedule(schedule);
    if (schedule.type === 'series' && this.store.isCancelled(id)) {
      throw new Error(`Timed series ${id} was permanently cancelled.`);
    }
  }

  private createDefinition(id: string, input: SchedulerMessageInput, schedule: TimedSchedule,
    reconsider: ReconsiderHandler): TimedDefinition {
    const intervalMs = schedule.type === 'series' ? schedule.everySeconds * 1_000 : 0;
    const cursor = schedule.type === 'series' ? this.store.cursor(id) : null;
    const startAtMs = schedule.type === 'once' ? schedule.at.getTime()
      : schedule.startAt?.getTime() ?? this.nowMs() + intervalMs;
    return { id, message: resolveMessage(input), schedule, reconsider,
      createdSequence: this.nextSequence++, nextAtMs: cursor === null ? startAtMs : cursor + intervalMs };
  }

  private snapshot(definition: TimedDefinition): TimedEntry {
    return { id: definition.id, message: definition.message, schedule: definition.schedule,
      nextAt: new Date(definition.nextAtMs), occurrenceId: this.occurrenceId(definition) };
  }

  private readonly compare = (a: TimedDefinition, b: TimedDefinition): number =>
    a.nextAtMs - b.nextAtMs || a.createdSequence - b.createdSequence;

  private seriesIdFromOccurrence(id: string): string | null {
    if (!id.startsWith('occ:')) return null;
    const separator = id.lastIndexOf(':');
    return separator > 4 ? id.slice(4, separator) : null;
  }

  private removeOccurrence(id: string): RemoveResult {
    const seriesId = this.seriesIdFromOccurrence(id);
    const definition = seriesId ? this.definitions.get(seriesId) : undefined;
    if (!definition || this.occurrenceId(definition) !== id) return 'not-found';
    this.advance(definition);
    return 'removed';
  }

  private advanceSeries(definition: TimedDefinition): void {
    if (definition.schedule.type !== 'series') return;
    this.store.setCursor(definition.id, definition.nextAtMs);
    definition.nextAtMs += definition.schedule.everySeconds * 1_000;
    if (definition.schedule.endAt && definition.nextAtMs > definition.schedule.endAt.getTime()) {
      this.definitions.delete(definition.id);
    }
  }

  private async processMissed(definition: TimedDefinition, now: number): Promise<void> {
    if (definition.nextAtMs >= now - RECONSIDERATION_HORIZON_MS) {
      await this.reconsider(definition, 'runtime-delay');
      return;
    }
    this.logger.info({
      event: 'scheduler.occurrence_omitted',
      seriesId: definition.id, scheduledAt: toIso(definition.nextAtMs),
    }, 'Omitted stale timed occurrence');
    this.advance(definition);
  }

  private omit(definition: TimedDefinition, reason: ReconsiderReason): void {
    this.logger.info({
      event: 'scheduler.occurrence_omitted',
      scheduleId: definition.id, scheduledAt: toIso(definition.nextAtMs), reason,
    }, 'Omitted stale timed occurrence');
    this.advance(definition);
  }
}
