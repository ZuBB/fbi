import { describe, expect, test } from 'bun:test';

import {
  calculateCommandRepeatIntervalMs,
  getNextHourlyCommandRunAtMs,
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  PERMANENT_SCHEDULE_IDS,
  schedulePermanentSchedules,
} from '../permanent-schedules.js';
import { DeciderScheduler, type ScheduledCommandSnapshot } from '../decider-scheduler.js';
import type { LoggerInstance } from '../../../shared/index.js';
import { commands as fishingCommands, FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import type { StatesRepository } from '../../../infra/db/index.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

const statesRepository = {
  async findCurrentStates() {
    return [];
  },
} as unknown as StatesRepository;

describe('permanent schedules', () => {
  test('generic hourly commands run at the first second of the hour', () => {
    const runAtMs = getNextHourlyCommandRunAtMs(new Date(2026, 6, 7, 10, 30, 0, 0));

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 1, 0).getTime());
  });

  test('weather runs at second 20 of the hour', () => {
    const runAtMs = getNextHourlyWeatherRunAtMs(new Date(2026, 6, 7, 10, 30, 0, 0));

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 20, 0).getTime());
  });

  test('weather catches up on startup only during minute zero after second 20', async () => {
    const messages: string[] = [];
    const enqueueOutgoingMessage = async (message: string) => {
      messages.push(message);
    };

    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 10, 0, 19, 0),
    });
    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 10, 0, 20, 0),
    });
    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 10, 1, 0, 0),
    });

    expect(messages).toEqual(['!погода']);
  });

  test('calculates repeat interval from command cooldown and state modifier', async () => {
    await expect(
      calculateCommandRepeatIntervalMs(fishingCommands[FishingCommands.FISHING], statesRepository),
    ).resolves.toBe(fishingCommands[FishingCommands.FISHING].cooldownMs);
  });

  test('registers only weather as a permanent schedule', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new DeciderScheduler(
      async (_schedule: ScheduledCommandSnapshot) => {},
      logger,
      {
        nowMs: () => nowMs,
        setTimeout() {
          return 1 as unknown as ReturnType<typeof setTimeout>;
        },
        clearTimeout() {},
      },
    );

    await schedulePermanentSchedules({ scheduler, logger, statesRepository });

    const schedules = scheduler.list();

    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      id: PERMANENT_SCHEDULE_IDS.hourlyWeather,
    });
  });
});
