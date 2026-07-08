import { describe, expect, test } from 'bun:test';

import {
  DeciderScheduler,
  duration,
  timeOfDay,
  type ScheduledCommandSnapshot,
} from '../decider-scheduler.js';
import type { LoggerInstance } from '../../../shared/index.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

const createTestScheduler = (nowMs: number) => {
  const timers: Array<{ handler: () => void; delayMs: number }> = [];
  const clearedTimers: ReturnType<typeof setTimeout>[] = [];
  const executed: ScheduledCommandSnapshot[] = [];

  const scheduler = new DeciderScheduler(
    async (schedule) => {
      executed.push(schedule);
    },
    logger,
    {
      nowMs: () => nowMs,
      setTimeout(handler, delayMs) {
        timers.push({ handler, delayMs });
        return timers.length as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout(timer) {
        clearedTimers.push(timer);
      },
    },
  );

  return { scheduler, timers, clearedTimers, executed };
};

describe('DeciderScheduler', () => {
  test('schedules a command by relative duration', () => {
    const { scheduler, timers } = createTestScheduler(1_000);

    const schedule = scheduler.runIn('!погода', duration.seconds(30), { id: 'weather-soon' });

    expect(schedule).toMatchObject({
      id: 'weather-soon',
      kind: 'once',
      command: '!погода',
      skipCommandSending: false,
      nextRunAtMs: 31_000,
    });
    expect(timers[0]?.delayMs).toBe(30_000);
  });

  test('schedules a command by time of day and rolls elapsed times to tomorrow', () => {
    const nowMs = new Date(2026, 6, 7, 10, 0, 0, 0).getTime();
    const { scheduler } = createTestScheduler(nowMs);

    const schedule = scheduler.runAt('!погода', timeOfDay(9, 30), { id: 'morning-weather' });

    expect(schedule.nextRunAtMs).toBe(new Date(2026, 6, 8, 9, 30, 0, 0).getTime());
  });

  test('schedules repeated commands with start and end bounds', () => {
    const { scheduler, timers } = createTestScheduler(10_000);

    const schedule = scheduler.repeatEvery('базар', duration.clock(1, 30), {
      id: 'market-refresh',
      startIn: duration.seconds(10),
      endIn: duration.hours(4),
    });

    expect(schedule).toMatchObject({
      id: 'market-refresh',
      kind: 'repeat',
      command: 'базар',
      skipCommandSending: false,
      intervalMs: 90 * 60 * 1000,
      nextRunAtMs: 20_000,
      endAtMs: 10_000 + 4 * 60 * 60 * 1000,
    });
    expect(timers[0]?.delayMs).toBe(10_000);
  });

  test('uses schedule ids idempotently unless replace is requested', () => {
    const { scheduler, clearedTimers } = createTestScheduler(1_000);

    const first = scheduler.runIn('first', duration.seconds(30), { id: 'same-id' });
    const second = scheduler.runIn('second', duration.minutes(5), { id: 'same-id' });
    const replaced = scheduler.runIn('second', duration.minutes(5), {
      id: 'same-id',
      replace: true,
    });

    expect(second).toEqual(first);
    expect(replaced.command).toBe('second');
    expect(replaced.nextRunAtMs).toBe(301_000);
    expect(clearedTimers).toHaveLength(1);
  });

  test('accepts command definitions', () => {
    const { scheduler } = createTestScheduler(1_000);

    const schedule = scheduler.runIn(
      { text: '!погода' },
      duration.seconds(5),
      { id: 'command-definition' },
    );

    expect(schedule.command).toBe('!погода');
    expect(schedule.skipCommandSending).toBe(false);
  });

  test('preserves explicit skip-command-sending command definitions', () => {
    const { scheduler } = createTestScheduler(1_000);

    const schedule = scheduler.runIn(
      { text: '!skip', skipCommandSending: true },
      duration.seconds(5),
      { id: 'skip-command-sending-command' },
    );

    expect(schedule.skipCommandSending).toBe(true);
  });
});
