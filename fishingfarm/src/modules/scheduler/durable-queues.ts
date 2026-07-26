import { and, asc, eq, sql } from 'drizzle-orm';

import {
  outgoingCommands,
  scheduledActions,
  type OutgoingCommandRow,
  type ScheduledActionRow,
} from '../../infra/db/schema.js';
import type { MessageScheduler } from './message-scheduler.js';
import type {
  OrdinalPriority,
  ReconsiderHandler,
  RemoveResult,
  SchedulerId,
  SchedulerMessageInput,
  TimedEntry,
  TimedMessageOptions,
  TimedSchedule,
} from './scheduler.types.js';
import {
  DEFAULT_PRIORITY,
  resolveMessage,
  validatePriority,
  validateSchedule,
} from './scheduler.utils.js';

export class DurableEmergencyQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, 'emergency', 0);
  }
  list(): OutgoingCommandRow[] { return this.scheduler.list().emergency; }
}

export class DurableUrgentQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  prependMessageToHead(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, 'urgent', DEFAULT_PRIORITY, 'head');
  }
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, 'urgent', DEFAULT_PRIORITY, 'tail');
  }
  list(): OutgoingCommandRow[] { return this.scheduler.list().urgent; }
}

export class DurableOrdinalQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(input: SchedulerMessageInput, priority: OrdinalPriority = DEFAULT_PRIORITY): string {
    validatePriority(priority);
    return this.scheduler.enqueue(input, 'ordinal', priority);
  }
  reprioritize(id: SchedulerId, priority: OrdinalPriority): boolean {
    validatePriority(priority);
    const persistentId = this.scheduler.resolveCommandId(id);
    if (!persistentId) return false;
    return this.scheduler.db.update(outgoingCommands).set({
      priority, updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingCommands.id, persistentId),
      eq(outgoingCommands.lane, 'ordinal'),
      eq(outgoingCommands.status, 'pending'),
    )).run().changes > 0;
  }
  list(): OutgoingCommandRow[] { return this.scheduler.list().ordinal; }
}

export class DurableTimedQueue {
  constructor(private readonly scheduler: MessageScheduler) {}

  // oxlint-disable-next-line complexity
  scheduleMessage(
    input: SchedulerMessageInput,
    options: TimedMessageOptions,
    _reconsider: ReconsiderHandler,
  ): TimedEntry {
    const message = resolveMessage(input);
    const id = options.id ?? `timed:${crypto.randomUUID()}`;
    validateSchedule(options.schedule);
    const existing = this.get(id);
    if (existing?.status === 'cancelled') {
      throw new Error(`Timed series ${id} was permanently cancelled.`);
    }
    const nextRun = options.schedule.type === 'once'
      ? options.schedule.at
      : options.schedule.startAt ?? new Date(
        this.scheduler.nowMs() + options.schedule.everySeconds * 1_000,
      );
    this.scheduler.db.insert(scheduledActions).values({
      id,
      channel: message.channel,
      message: message.message,
      skip_command_sending: message.skipCommandSending ? 1 : 0,
      schedule_type: options.schedule.type,
      next_run_at: nextRun.toISOString(),
      every_seconds: options.schedule.type === 'series' ? options.schedule.everySeconds : null,
      end_at: options.schedule.type === 'series' ? options.schedule.endAt?.toISOString() ?? null : null,
      status: 'active',
    }).onConflictDoUpdate({
      target: scheduledActions.id,
      set: {
        channel: message.channel,
        message: message.message,
        skip_command_sending: message.skipCommandSending ? 1 : 0,
        schedule_type: options.schedule.type,
        every_seconds: options.schedule.type === 'series' ? options.schedule.everySeconds : null,
        end_at: options.schedule.type === 'series'
          ? options.schedule.endAt?.toISOString() ?? null
          : null,
        status: 'active',
        updated_at: sql`CURRENT_TIMESTAMP`,
      },
    }).run();
    this.scheduler.notifyChange();
    return this.snapshot(this.get(id)!);
  }

  scheduleMessageAfterSeconds(
    input: SchedulerMessageInput,
    seconds: number,
    reconsider: ReconsiderHandler,
  ): TimedEntry {
    if (!Number.isInteger(seconds) || seconds < 0) {
      throw new Error('Timed schedule delay must be a non-negative integer number of seconds.');
    }
    return this.scheduleMessage(input, {
      schedule: { type: 'once', at: new Date(this.scheduler.nowMs() + seconds * 1_000) },
    }, reconsider);
  }

  list(): TimedEntry[] {
    return this.scheduler.db.select().from(scheduledActions)
      .where(eq(scheduledActions.status, 'active'))
      .orderBy(asc(scheduledActions.next_run_at), asc(scheduledActions.id)).all()
      .map((row): TimedEntry => this.snapshot(row));
  }

  reschedule(id: SchedulerId, schedule: TimedSchedule): boolean {
    validateSchedule(schedule);
    const next = schedule.type === 'once'
      ? schedule.at
      : schedule.startAt ?? new Date(this.scheduler.nowMs() + schedule.everySeconds * 1_000);
    const result = this.scheduler.db.update(scheduledActions).set({
      schedule_type: schedule.type,
      next_run_at: next.toISOString(),
      every_seconds: schedule.type === 'series' ? schedule.everySeconds : null,
      end_at: schedule.type === 'series' ? schedule.endAt?.toISOString() ?? null : null,
      status: 'active',
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(scheduledActions.id, id),
      eq(scheduledActions.status, 'active'),
    )).run();
    this.scheduler.notifyChange();
    return result.changes > 0;
  }

  cancelSeries(id: SchedulerId): RemoveResult { return this.cancel(id); }

  cancelSeriesByOccurrenceId(occurrenceId: SchedulerId): RemoveResult {
    if (!occurrenceId.startsWith('occ:')) return 'not-found';
    const separator = occurrenceId.lastIndexOf(':');
    return separator > 4 ? this.cancel(occurrenceId.slice(4, separator)) : 'not-found';
  }

  remove(id: SchedulerId): RemoveResult {
    return id.startsWith('occ:') ? this.cancelSeriesByOccurrenceId(id) : this.cancel(id);
  }

  private cancel(id: SchedulerId): RemoveResult {
    const result = this.scheduler.db.update(scheduledActions).set({
      status: 'cancelled', updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(scheduledActions.id, id),
      eq(scheduledActions.status, 'active'),
    )).run();
    this.scheduler.db.update(outgoingCommands).set({
      status: 'cancelled', updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingCommands.origin_series_id, id),
      eq(outgoingCommands.status, 'pending'),
    )).run();
    this.scheduler.notifyChange();
    return result.changes > 0 ? 'removed' : 'not-found';
  }

  private get(id: string): ScheduledActionRow | null {
    return this.scheduler.db.select().from(scheduledActions)
      .where(eq(scheduledActions.id, id)).limit(1).get() ?? null;
  }

  private snapshot(row: ScheduledActionRow): TimedEntry {
    const nextAt = new Date(row.next_run_at);
    return {
      id: row.id,
      message: {
        channel: row.channel,
        message: row.message,
        skipCommandSending: row.skip_command_sending === 1,
      },
      schedule: row.schedule_type === 'once'
        ? { type: 'once', at: nextAt }
        : {
          type: 'series',
          everySeconds: row.every_seconds!,
          startAt: nextAt,
          endAt: row.end_at ? new Date(row.end_at) : undefined,
        },
      nextAt,
      occurrenceId: `occ:${row.id}:${nextAt.getTime()}`,
    };
  }
}
