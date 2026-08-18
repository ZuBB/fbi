// oxlint-disable max-lines -- durable queue adapters share persistence helpers
import { and, asc, eq, sql } from 'drizzle-orm';

import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';

const LEGACY_ID_PREFIX_LENGTH = 4;

const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const HEAD_VALUE = 'head';
const TAIL_VALUE = 'tail';
const ORDINAL_VALUE = 'ordinal';
const PENDING_VALUE = 'pending';
const CANCELLED_VALUE = 'cancelled';
const SERIES_VALUE = 'series';
const ACTIVE_VALUE = 'active';
const ONCE_VALUE = 'once';
const OCC_VALUE = 'occ:';
const NOT_FOUND_VALUE = 'not-found';
const REMOVED_VALUE = 'removed';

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
    return this.scheduler.enqueue(input, EMERGENCY_VALUE, 0);
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.list().emergency;
  }
}

export class DurableUrgentQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  prependMessageToHead(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(
      input,
      URGENT_VALUE,
      DEFAULT_PRIORITY,
      HEAD_VALUE,
    );
  }
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(
      input,
      URGENT_VALUE,
      DEFAULT_PRIORITY,
      TAIL_VALUE,
    );
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.list().urgent;
  }
}

export class DurableOrdinalQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(
    input: SchedulerMessageInput,
    priority: OrdinalPriority = DEFAULT_PRIORITY,
  ): string {
    validatePriority(priority);
    return this.scheduler.enqueue(input, ORDINAL_VALUE, priority);
  }
  reprioritize(id: SchedulerId, priority: OrdinalPriority): boolean {
    validatePriority(priority);
    const persistentId = this.scheduler.resolveCommandId(id);
    if (!persistentId) return false;
    return (
      this.scheduler.db
        .update(outgoingCommands)
        .set({
          priority,
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(outgoingCommands.id, persistentId),
            eq(outgoingCommands.lane, ORDINAL_VALUE),
            eq(outgoingCommands.status, PENDING_VALUE),
          ),
        )
        .run().changes > 0
    );
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.list().ordinal;
  }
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
    if (existing?.status === CANCELLED_VALUE && !options.reviveCancelled) {
      throw new Error(`Timed series ${id} was permanently cancelled.`);
    }
    const nextRun =
      options.schedule.type === 'once'
        ? options.schedule.at
        : (options.schedule.startAt ??
          new Date(
            this.scheduler.nowMs() +
              options.schedule.everySeconds * MILLISECONDS_PER_SECOND,
          ));
    this.scheduler.db
      .insert(scheduledActions)
      .values({
        id,
        channel: message.channel,
        message: message.message,
        skip_command_sending: message.skipCommandSending ? 1 : 0,
        required_position: message.requiredPosition ?? null,
        schedule_type: options.schedule.type,
        next_run_at: nextRun.toISOString(),
        every_seconds:
          options.schedule.type === SERIES_VALUE
            ? options.schedule.everySeconds
            : null,
        end_at:
          options.schedule.type === SERIES_VALUE
            ? (options.schedule.endAt?.toISOString() ?? null)
            : null,
        status: ACTIVE_VALUE,
      })
      .onConflictDoUpdate({
        target: scheduledActions.id,
        set: {
          channel: message.channel,
          message: message.message,
          skip_command_sending: message.skipCommandSending ? 1 : 0,
          required_position: message.requiredPosition ?? null,
          schedule_type: options.schedule.type,
          next_run_at: nextRun.toISOString(),
          every_seconds:
            options.schedule.type === SERIES_VALUE
              ? options.schedule.everySeconds
              : null,
          end_at:
            options.schedule.type === SERIES_VALUE
              ? (options.schedule.endAt?.toISOString() ?? null)
              : null,
          status: ACTIVE_VALUE,
          updated_at: sql`CURRENT_TIMESTAMP`,
        },
      })
      .run();
    this.scheduler.notifyChange();
    return this.snapshot(this.get(id)!);
  }

  scheduleMessageAfterSeconds(
    input: SchedulerMessageInput,
    seconds: number,
    reconsider: ReconsiderHandler,
  ): TimedEntry {
    if (!Number.isInteger(seconds) || seconds < 0) {
      throw new Error(
        'Timed schedule delay must be a non-negative integer number of seconds.',
      );
    }
    return this.scheduleMessage(
      input,
      {
        schedule: {
          type: ONCE_VALUE,
          at: new Date(
            this.scheduler.nowMs() + seconds * MILLISECONDS_PER_SECOND,
          ),
        },
      },
      reconsider,
    );
  }

  list(): TimedEntry[] {
    return this.scheduler.db
      .select()
      .from(scheduledActions)
      .where(eq(scheduledActions.status, ACTIVE_VALUE))
      .orderBy(asc(scheduledActions.next_run_at), asc(scheduledActions.id))
      .all()
      .map((row): TimedEntry => this.snapshot(row));
  }

  reschedule(id: SchedulerId, schedule: TimedSchedule): boolean {
    validateSchedule(schedule);
    const next =
      schedule.type === 'once'
        ? schedule.at
        : (schedule.startAt ??
          new Date(
            this.scheduler.nowMs() +
              schedule.everySeconds * MILLISECONDS_PER_SECOND,
          ));
    const result = this.scheduler.db
      .update(scheduledActions)
      .set({
        schedule_type: schedule.type,
        next_run_at: next.toISOString(),
        every_seconds:
          schedule.type === 'series' ? schedule.everySeconds : null,
        end_at:
          schedule.type === 'series'
            ? (schedule.endAt?.toISOString() ?? null)
            : null,
        status: 'active',
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(eq(scheduledActions.id, id), eq(scheduledActions.status, 'active')),
      )
      .run();
    this.scheduler.notifyChange();
    return result.changes > 0;
  }

  cancelSeries(id: SchedulerId): RemoveResult {
    return this.cancel(id);
  }

  cancelSeriesByOccurrenceId(occurrenceId: SchedulerId): RemoveResult {
    if (!occurrenceId.startsWith(OCC_VALUE)) return NOT_FOUND_VALUE;
    const separator = occurrenceId.lastIndexOf(':');
    return separator > LEGACY_ID_PREFIX_LENGTH
      ? this.cancel(occurrenceId.slice(LEGACY_ID_PREFIX_LENGTH, separator))
      : NOT_FOUND_VALUE;
  }

  remove(id: SchedulerId): RemoveResult {
    return id.startsWith(OCC_VALUE)
      ? this.cancelSeriesByOccurrenceId(id)
      : this.cancel(id);
  }

  private cancel(id: SchedulerId): RemoveResult {
    const result = this.scheduler.db
      .update(scheduledActions)
      .set({
        status: 'cancelled',
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(eq(scheduledActions.id, id), eq(scheduledActions.status, 'active')),
      )
      .run();
    this.scheduler.db
      .update(outgoingCommands)
      .set({
        status: CANCELLED_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(outgoingCommands.origin_series_id, id),
          eq(outgoingCommands.status, PENDING_VALUE),
        ),
      )
      .run();
    this.scheduler.notifyChange();
    return result.changes > 0 ? REMOVED_VALUE : NOT_FOUND_VALUE;
  }

  private get(id: string): ScheduledActionRow | null {
    return (
      this.scheduler.db
        .select()
        .from(scheduledActions)
        .where(eq(scheduledActions.id, id))
        .limit(1)
        .get() ?? null
    );
  }

  private snapshot(row: ScheduledActionRow): TimedEntry {
    const nextAt = new Date(row.next_run_at);
    return {
      id: row.id,
      message: {
        channel: row.channel,
        message: row.message,
        skipCommandSending: row.skip_command_sending === 1,
        requiredPosition: row.required_position ?? undefined,
      },
      schedule:
        row.schedule_type === ONCE_VALUE
          ? { type: ONCE_VALUE, at: nextAt }
          : {
              type: SERIES_VALUE,
              everySeconds: row.every_seconds!,
              startAt: nextAt,
              endAt: row.end_at ? new Date(row.end_at) : undefined,
            },
      nextAt,
      occurrenceId: `occ:${row.id}:${nextAt.getTime()}`,
    };
  }
}
