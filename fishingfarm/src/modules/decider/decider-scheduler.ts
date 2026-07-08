import type { LoggerInstance } from '../../shared/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';

export type DurationInput =
  | number
  | {
      hours?: number;
      minutes?: number;
      seconds?: number;
      milliseconds?: number;
    };

export type TimeOfDay = {
  hour: number;
  minute?: number;
  second?: number;
};

export type ScheduledCommandInput =
  | string
  | (
    Pick<CommandDefinition, 'text'> &
    Partial<Pick<CommandDefinition, 'skipCommandSending'>>
  );

export type ScheduleOptions = {
  id?: string;
  replace?: boolean;
};

export type RepeatScheduleOptions = ScheduleOptions & {
  startIn?: DurationInput;
  startAt?: Date | TimeOfDay;
  endIn?: DurationInput;
  endAt?: Date | TimeOfDay;
};

type ScheduleKind = 'once' | 'repeat';

type TimerHandle = ReturnType<typeof setTimeout>;

type SchedulerClock = {
  nowMs(): number;
  setTimeout(handler: () => void, delayMs: number): TimerHandle;
  clearTimeout(timer: TimerHandle): void;
};

export type ScheduledCommandSnapshot = {
  id: string;
  kind: ScheduleKind;
  command: string;
  skipCommandSending: boolean;
  nextRunAtMs: number;
  intervalMs?: number;
  startAtMs?: number;
  endAtMs?: number;
  runCount: number;
};

type ActiveSchedule = ScheduledCommandSnapshot & {
  timer: TimerHandle | null;
};

const MAX_TIMEOUT_MS = 2_147_483_647;

const defaultClock: SchedulerClock = {
  nowMs: Date.now,
  setTimeout(handler, delayMs) {
    return setTimeout(handler, delayMs);
  },
  clearTimeout(timer) {
    clearTimeout(timer);
  },
};

export const duration = {
  milliseconds(milliseconds: number): DurationInput {
    return { milliseconds };
  },
  seconds(seconds: number): DurationInput {
    return { seconds };
  },
  minutes(minutes: number): DurationInput {
    return { minutes };
  },
  hours(hours: number): DurationInput {
    return { hours };
  },
  clock(hours: number, minutes = 0, seconds = 0): DurationInput {
    return { hours, minutes, seconds };
  },
};

export const timeOfDay = (hour: number, minute = 0, second = 0): TimeOfDay => ({
  hour,
  minute,
  second,
});

const snapshotSchedule = (schedule: ActiveSchedule): ScheduledCommandSnapshot => ({
  id: schedule.id,
  kind: schedule.kind,
  command: schedule.command,
  skipCommandSending: schedule.skipCommandSending,
  nextRunAtMs: schedule.nextRunAtMs,
  intervalMs: schedule.intervalMs,
  startAtMs: schedule.startAtMs,
  endAtMs: schedule.endAtMs,
  runCount: schedule.runCount,
});

const resolveScheduledCommand = (command: ScheduledCommandInput) => {
  if (typeof command === 'string') {
    return { text: command, skipCommandSending: false };
  }

  return {
    text: command.text,
    skipCommandSending: command.skipCommandSending === true,
  };
};

const resolveDurationMs = (input: DurationInput) => {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) {
      throw new Error('Duration must be a positive finite number.');
    }

    return Math.floor(input);
  }

  const durationMs =
    (input.hours ?? 0) * 60 * 60 * 1000 +
    (input.minutes ?? 0) * 60 * 1000 +
    (input.seconds ?? 0) * 1000 +
    (input.milliseconds ?? 0);

  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error('Duration must be positive.');
  }

  return Math.floor(durationMs);
};

const resolveRunAtMs = (input: Date | TimeOfDay, nowMs: number) => {
  if (input instanceof Date) {
    const timeMs = input.getTime();

    if (!Number.isFinite(timeMs)) {
      throw new Error('Schedule date is invalid.');
    }

    return timeMs;
  }

  const { hour, minute = 0, second = 0 } = input;

  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    !Number.isInteger(second) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw new Error('Time of day must be a valid hh:mm:ss value.');
  }

  const next = new Date(nowMs);

  next.setHours(hour, minute, second, 0);

  if (next.getTime() <= nowMs) {
    next.setDate(next.getDate() + 1);
  }

  return next.getTime();
};

const computeNextRepeatRunAtMs = (lastRunAtMs: number, intervalMs: number, nowMs: number) => {
  const missedIntervals = Math.max(1, Math.floor((nowMs - lastRunAtMs) / intervalMs) + 1);

  return lastRunAtMs + missedIntervals * intervalMs;
};

export class DeciderScheduler {
  private readonly schedules = new Map<string, ActiveSchedule>();
  private nextScheduleNumber = 1;
  private readonly clock: SchedulerClock;

  constructor(
    private readonly execute: (schedule: ScheduledCommandSnapshot) => Promise<void>,
    private readonly logger: LoggerInstance,
    clock: Partial<SchedulerClock> = {},
  ) {
    this.clock = {
      ...defaultClock,
      ...clock,
    };
  }

  runIn(
    command: ScheduledCommandInput,
    delay: DurationInput,
    options: ScheduleOptions = {},
  ) {
    const runAtMs = this.clock.nowMs() + resolveDurationMs(delay);

    return this.scheduleOnce(command, runAtMs, options);
  }

  runAt(
    command: ScheduledCommandInput,
    runAt: Date | TimeOfDay,
    options: ScheduleOptions = {},
  ) {
    return this.scheduleOnce(command, resolveRunAtMs(runAt, this.clock.nowMs()), options);
  }

  nowMs() {
    return this.clock.nowMs();
  }

  repeatEvery(
    command: ScheduledCommandInput,
    interval: DurationInput,
    options: RepeatScheduleOptions = {},
  ) {
    const nowMs = this.clock.nowMs();
    const intervalMs = resolveDurationMs(interval);
    const startAtMs =
      options.startAt === undefined
        ? undefined
        : resolveRunAtMs(options.startAt, nowMs);
    const startInMs =
      options.startIn === undefined ? undefined : resolveDurationMs(options.startIn);
    const endAtMs =
      options.endAt === undefined ? undefined : resolveRunAtMs(options.endAt, nowMs);
    const endInMs =
      options.endIn === undefined ? undefined : resolveDurationMs(options.endIn);

    if (startAtMs !== undefined && startInMs !== undefined) {
      throw new Error('Use either startAt or startIn, not both.');
    }

    if (endAtMs !== undefined && endInMs !== undefined) {
      throw new Error('Use either endAt or endIn, not both.');
    }

    const nextRunAtMs =
      startAtMs ?? (startInMs === undefined ? nowMs + intervalMs : nowMs + startInMs);
    const resolvedEndAtMs = endAtMs ?? (endInMs === undefined ? undefined : nowMs + endInMs);

    if (resolvedEndAtMs !== undefined && nextRunAtMs > resolvedEndAtMs) {
      throw new Error('Schedule ends before its first run.');
    }

    const resolvedCommand = resolveScheduledCommand(command);

    return this.register({
      id: this.resolveScheduleId(options),
      kind: 'repeat',
      command: resolvedCommand.text,
      skipCommandSending: resolvedCommand.skipCommandSending,
      intervalMs,
      startAtMs: nextRunAtMs,
      endAtMs: resolvedEndAtMs,
      nextRunAtMs,
      runCount: 0,
      timer: null,
    }, options);
  }

  has(id: string) {
    return this.schedules.has(id);
  }

  list() {
    return [...this.schedules.values()]
      .map(snapshotSchedule)
      .sort((left, right) => left.nextRunAtMs - right.nextRunAtMs);
  }

  cancel(id: string) {
    const schedule = this.schedules.get(id);

    if (!schedule) {
      return false;
    }

    this.clearTimer(schedule);
    this.schedules.delete(id);

    return true;
  }

  stop() {
    for (const schedule of this.schedules.values()) {
      this.clearTimer(schedule);
    }

    this.schedules.clear();
  }

  private scheduleOnce(
    command: ScheduledCommandInput,
    runAtMs: number,
    options: ScheduleOptions,
  ) {
    if (runAtMs <= this.clock.nowMs()) {
      throw new Error('Schedule time must be in the future.');
    }

    const resolvedCommand = resolveScheduledCommand(command);

    return this.register({
      id: this.resolveScheduleId(options),
      kind: 'once',
      command: resolvedCommand.text,
      skipCommandSending: resolvedCommand.skipCommandSending,
      nextRunAtMs: runAtMs,
      runCount: 0,
      timer: null,
    }, options);
  }

  private register(schedule: ActiveSchedule, options: ScheduleOptions) {
    const existingSchedule = this.schedules.get(schedule.id);

    if (existingSchedule) {
      if (!options.replace) {
        return snapshotSchedule(existingSchedule);
      }

      this.clearTimer(existingSchedule);
    }

    this.schedules.set(schedule.id, schedule);
    this.arm(schedule);

    return snapshotSchedule(schedule);
  }

  private resolveScheduleId(options: ScheduleOptions) {
    if (options.id) {
      return options.id;
    }

    const id = `sch_${this.nextScheduleNumber}`;

    this.nextScheduleNumber += 1;

    return id;
  }

  private arm(schedule: ActiveSchedule) {
    const delayMs = Math.max(
      0,
      Math.min(schedule.nextRunAtMs - this.clock.nowMs(), MAX_TIMEOUT_MS),
    );

    schedule.timer = this.clock.setTimeout(() => {
      void this.runDueSchedule(schedule.id).catch((error) => {
        this.logger.error('Failed to run scheduled command', {
          scheduleId: schedule.id,
          error,
        });
      });
    }, delayMs);
  }

  private async runDueSchedule(id: string) {
    const schedule = this.schedules.get(id);

    if (!schedule) {
      return;
    }

    schedule.timer = null;

    const nowMs = this.clock.nowMs();

    if (schedule.endAtMs !== undefined && nowMs > schedule.endAtMs) {
      this.schedules.delete(id);
      return;
    }

    await this.execute(snapshotSchedule(schedule));
    schedule.runCount += 1;

    if (schedule.kind === 'once') {
      this.schedules.delete(id);
      return;
    }

    if (schedule.intervalMs === undefined) {
      this.schedules.delete(id);
      return;
    }

    const nextRunAtMs = computeNextRepeatRunAtMs(
      schedule.nextRunAtMs,
      schedule.intervalMs,
      this.clock.nowMs(),
    );

    if (schedule.endAtMs !== undefined && nextRunAtMs > schedule.endAtMs) {
      this.schedules.delete(id);
      return;
    }

    schedule.nextRunAtMs = nextRunAtMs;
    this.arm(schedule);
  }

  private clearTimer(schedule: ActiveSchedule) {
    if (!schedule.timer) {
      return;
    }

    this.clock.clearTimeout(schedule.timer);
    schedule.timer = null;
  }
}
