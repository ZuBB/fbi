import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../infra/db/client.js';
import { closeInMemoryDatabase, createInMemoryDatabase } from '../../../infra/db/test-utils.js';
import type { StatesRepository } from '../../../infra/db/index.js';
import type { LoggerInstance } from '../../../shared/index.js';
import { MessageScheduler } from '../../scheduler/index.js';
import {
  createCommandResponseScheduleMemory,
  syncMessageSchedulerCommandResponses,
} from '../command-response-schedules.js';
import { PERMANENT_SCHEDULE_IDS } from '../permanent-schedules.js';

const logger: LoggerInstance = { info() {}, warn() {}, error() {} };
const statesRepository = {} as StatesRepository;

describe('syncMessageSchedulerCommandResponses', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = createInMemoryDatabase();
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('schedules missing fishing and exploration responses through timed backend', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);

    await syncMessageSchedulerCommandResponses({
      logger,
      memory: createCommandResponseScheduleMemory(),
      nowMs,
      scheduler,
      states: [],
      statesRepository,
    });

    expect(scheduler.timed.list()).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
        nextAt: new Date(nowMs + 1),
      }),
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.repeatExplorationUntilMorning,
        nextAt: new Date(nowMs + 2001),
      }),
    ]);
  });

  test('does not duplicate schedules while the same state is pending', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();
    const options = { logger, memory, nowMs, scheduler, states: [], statesRepository };

    await syncMessageSchedulerCommandResponses(options);
    await syncMessageSchedulerCommandResponses(options);

    expect(scheduler.timed.list()).toHaveLength(2);
  });

  test('does not recreate a consumed timed schedule while its command is pending', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();
    memory.pendingKeys.set(
      PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
      'missing-response',
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
      statesRepository,
    });

    expect(scheduler.timed.list()).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.repeatExplorationUntilMorning,
      }),
    ]);
  });
});
