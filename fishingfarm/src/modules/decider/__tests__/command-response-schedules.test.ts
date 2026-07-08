import { describe, expect, test } from 'bun:test';

import type { StatesRepository } from '../../../infra/db/index.js';
import type { StatesTable } from '../../../infra/db/schema.js';
import type { LoggerInstance } from '../../../shared/index.js';
import { getCommandResponseStateObjectType } from '../../../shared/protocol/command-response-state.js';
import { commands as fishingCommands, FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { commands as socialCommands, SocialCommands } from '../../../shared/protocol/commands/social.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncCommandResponseSchedules,
} from '../command-response-schedules.js';
import { DeciderScheduler, type ScheduledCommandSnapshot } from '../decider-scheduler.js';
import { PERMANENT_SCHEDULE_IDS } from '../permanent-schedules.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

const statesRepository = {} as StatesRepository;

const createScheduler = (nowMs: number) => {
  const timers: Array<{ handler: () => void; delayMs: number }> = [];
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
      clearTimeout() {},
    },
  );

  return { executed, scheduler, timers };
};

const createCommandResponseState = (
  commandId: string,
  lastResponseAt: string,
): StatesTable => ({
  changed_at: lastResponseAt,
  valid_till: null,
  object_type: getCommandResponseStateObjectType(commandId),
  player: '@gazdazubb',
  state: JSON.stringify({
    commandId,
    lastResponseAt,
  }),
});

describe('syncCommandResponseSchedules', () => {
  test('schedules due commands immediately when no response state exists', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const { scheduler } = createScheduler(nowMs);
    const memory = createCommandResponseScheduleMemory();

    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
      statesRepository,
    });

    const schedules = scheduler.list();

    expect(schedules).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
        command: fishingCommands[FishingCommands.FISHING].text,
        skipCommandSending: true,
        nextRunAtMs: nowMs + 1,
      }),
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.repeatExplorationUntilMorning,
        command: socialCommands[SocialCommands.SCOUT].text,
        skipCommandSending: true,
        nextRunAtMs: nowMs + 2001,
      }),
    ]);
  });

  test('keeps immediate schedules in the future when sync work takes time', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const { scheduler } = createScheduler(nowMs + 5);
    const memory = createCommandResponseScheduleMemory();

    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
      statesRepository,
    });

    const fishingSchedule = scheduler.list().find(
      (schedule) => schedule.id === PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
    );

    expect(fishingSchedule?.nextRunAtMs).toBe(nowMs + 6);
  });

  test('schedules next occurrence from last response timestamp', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const lastResponseAt = new Date(nowMs - 60_000).toISOString();
    const { scheduler } = createScheduler(nowMs);
    const memory = createCommandResponseScheduleMemory();

    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [
        createCommandResponseState(FishingCommands.FISHING, lastResponseAt),
      ],
      statesRepository,
    });

    const fishingSchedule = scheduler.list().find(
      (schedule) => schedule.id === PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
    );

    expect(fishingSchedule).toMatchObject({
      command: fishingCommands[FishingCommands.FISHING].text,
      skipCommandSending: true,
      nextRunAtMs: Date.parse(lastResponseAt) + 1000 * (2 * 60 + 55),
    });
  });

  test('does not reschedule same response timestamp after command was issued', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const lastResponseAt = new Date(nowMs - 10 * 60_000).toISOString();
    const { scheduler } = createScheduler(nowMs);
    const memory = createCommandResponseScheduleMemory();
    const states = [
      createCommandResponseState(FishingCommands.FISHING, lastResponseAt),
    ];

    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states,
      statesRepository,
    });
    markIssuedCommandResponseSchedule(
      memory,
      PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
    );
    scheduler.cancel(PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning);
    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states,
      statesRepository,
    });

    expect(
      scheduler.list().some(
        (schedule) => schedule.id === PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
      ),
    ).toBe(false);
  });

  test('skips schedules after the morning cutoff', async () => {
    const nowMs = new Date(2026, 6, 7, 6, 59, 0, 0).getTime();
    const lastResponseAt = new Date(nowMs).toISOString();
    const { scheduler } = createScheduler(nowMs);
    const memory = createCommandResponseScheduleMemory();

    await syncCommandResponseSchedules({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [
        createCommandResponseState(FishingCommands.FISHING, lastResponseAt),
      ],
      statesRepository,
    });

    expect(
      scheduler.list().some(
        (schedule) => schedule.id === PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
      ),
    ).toBe(false);
  });
});
