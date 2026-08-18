import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../infra/db/client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../infra/db/test-utils.js';
import { createCommandResponseScheduleMemory } from '../../modules/decider/command-response-schedules.js';
import { PERMANENT_SCHEDULE_IDS } from '../../modules/decider/permanent-schedules.js';
import { MessageScheduler } from '../../modules/scheduler/index.js';
import { createNoopLogger } from '../../shared/testing/noop-logger.js';
import { runCriticalStartupRoutines } from '../startup-routines.js';

describe('runCriticalStartupRoutines', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = createInMemoryDatabase();
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('schedules command loops and unknown-position recovery on startup', async () => {
    const nowMs = Date.parse('2026-08-03T08:00:00.000Z');
    const logger = createNoopLogger();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);

    await runCriticalStartupRoutines({
      commandResponseScheduleMemory: createCommandResponseScheduleMemory(),
      db,
      logger,
      scheduler,
    });

    expect(scheduler.timed.list()).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousScout,
        nextAt: new Date(nowMs + 1),
      }),
      expect.objectContaining({
        id: 'water-recovery',
        nextAt: new Date(nowMs + 2_000),
      }),
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        nextAt: new Date(nowMs + 2001),
      }),
    ]);
    expect(scheduler.urgent.list().map((row) => row.message)).toEqual([
      'виплисти',
    ]);
  });
});
