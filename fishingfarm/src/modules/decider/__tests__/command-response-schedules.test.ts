import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../infra/db/client.js';
import type { CurrentBuffRow, StatesTable } from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { getCommandResponseStateObjectType } from '../../../shared/protocol/command-response-state.js';
import { FILLER_COMMANDS } from '../../../shared/protocol/commands/filler.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../scheduler/index.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncMessageSchedulerCommandResponses,
} from '../command-response-schedules.js';
import { PERMANENT_SCHEDULE_IDS } from '../permanent-schedules.js';

const logger = createNoopLogger();

const createFishingResponseStates = (
  lastResponseAtMs: number,
): StatesTable[] => [
  {
    changed_at: new Date(lastResponseAtMs).toISOString(),
    valid_till: null,
    object_type: getCommandResponseStateObjectType(FishingCommands.FISHING),
    player: '@gazdazubb',
    state: JSON.stringify({
      commandId: FishingCommands.FISHING,
      lastResponseAt: new Date(lastResponseAtMs).toISOString(),
    }),
  },
];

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
    });

    expect(scheduler.timed.list()).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousScout,
        nextAt: new Date(nowMs + 1),
      }),
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        message: expect.objectContaining({ requiredPosition: 'water' }),
        nextAt: new Date(nowMs + 2001),
      }),
    ]);
  });

  test('does not duplicate schedules while the same state is pending', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();
    const options = { logger, memory, nowMs, scheduler, states: [] };

    await syncMessageSchedulerCommandResponses(options);
    await syncMessageSchedulerCommandResponses(options);

    expect(scheduler.timed.list()).toHaveLength(2);
  });

  test('does not recreate a consumed timed schedule while its command is pending', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    let clockMs = nowMs;
    const scheduler = new MessageScheduler(db, logger, () => clockMs);
    const memory = createCommandResponseScheduleMemory();

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    clockMs += 1;
    scheduler.materializeDueActions();

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });

    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
      }),
    );
    expect(
      scheduler
        .inspect()
        .timed.filter(
          ({ originSeriesId }) =>
            originSeriesId === PERMANENT_SCHEDULE_IDS.continuousFishing,
        ),
    ).toHaveLength(1);
  });

  test('recreates a pending schedule when no durable work remains', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();
    memory.pendingKeys.set(
      PERMANENT_SCHEDULE_IDS.continuousFishing,
      'water:missing-response',
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });

    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        nextAt: new Date(nowMs + 2001),
      }),
    );
  });

  test('does not rearm a command-response series while its occurrence is unsettled', async () => {
    const nowMs = new Date(2026, 6, 7, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();
    memory.pendingKeys.set(
      PERMANENT_SCHEDULE_IDS.continuousFishing,
      'water:missing-response',
    );
    scheduler.timed.scheduleMessage(
      'р',
      {
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        schedule: { type: 'once', at: new Date(nowMs) },
      },
      () => {},
    );
    scheduler.materializeDueActions();

    const claimed = await scheduler.claimNext();
    expect(claimed?.originSeriesId).toBe(
      PERMANENT_SCHEDULE_IDS.continuousFishing,
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    expect(
      scheduler.timed
        .list()
        .filter(({ id }) => id === PERMANENT_SCHEDULE_IDS.continuousFishing),
    ).toHaveLength(0);

    scheduler.markSent(claimed!);
    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    expect(
      scheduler.timed
        .list()
        .filter(({ id }) => id === PERMANENT_SCHEDULE_IDS.continuousFishing),
    ).toHaveLength(0);
  });

  test('schedules a fallback scout cycle when a sent command receives no response', async () => {
    const sentAtMs = Date.parse('2026-08-01T06:25:31.485Z');
    const scheduler = new MessageScheduler(db, logger, () => sentAtMs);
    const memory = createCommandResponseScheduleMemory();
    memory.pendingKeys.set(
      PERMANENT_SCHEDULE_IDS.continuousScout,
      'missing-response',
    );
    markIssuedCommandResponseSchedule(
      memory,
      PERMANENT_SCHEDULE_IDS.continuousScout,
      sentAtMs,
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory,
      nowMs: sentAtMs + 1_000,
      scheduler,
      states: [],
    });

    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousScout,
        nextAt: new Date(sentAtMs + 300_000),
      }),
    );
  });

  test('restores fishing and exploration loops after their previous schedules were cancelled', async () => {
    const nowMs = new Date(2026, 6, 8, 5, 30, 0, 0).getTime();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const scheduleIds = [
      PERMANENT_SCHEDULE_IDS.continuousScout,
      PERMANENT_SCHEDULE_IDS.continuousFishing,
    ];

    for (const id of scheduleIds) {
      scheduler.timed.scheduleMessage(
        id,
        { id, schedule: { type: 'once', at: new Date(nowMs - 1_000) } },
        () => {},
      );
      expect(await scheduler.remove(id)).toBe('removed');
    }

    await syncMessageSchedulerCommandResponses({
      logger,
      memory: createCommandResponseScheduleMemory(),
      nowMs,
      scheduler,
      states: [],
    });

    expect(scheduler.timed.list().map(({ id }) => id)).toEqual(scheduleIds);
  });

  test('keeps fishing and scout schedules running across 07:00', async () => {
    const nowMs = new Date(2026, 6, 7, 6, 59, 0, 0).getTime();
    const responseAt = new Date(nowMs).toISOString();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const states = [FishingCommands.FISHING, SocialCommands.SCOUT].map(
      (commandId) => ({
        changed_at: responseAt,
        valid_till: null,
        object_type: getCommandResponseStateObjectType(commandId),
        player: '@gazdazubb',
        state: JSON.stringify({ commandId, lastResponseAt: responseAt }),
      }),
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory: createCommandResponseScheduleMemory(),
      nowMs,
      scheduler,
      states,
    });

    expect(scheduler.timed.list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: PERMANENT_SCHEDULE_IDS.continuousScout,
          nextAt: new Date(nowMs + 300_000),
        }),
        expect.objectContaining({
          id: PERMANENT_SCHEDULE_IDS.continuousFishing,
          nextAt: new Date(nowMs + 300_000),
        }),
      ]),
    );
  });

  test('falls back to scout-first immediate schedules for invalid timestamps', async () => {
    const nowMs = Date.parse('2026-08-03T08:00:00.000Z');
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const states = [FishingCommands.FISHING, SocialCommands.SCOUT].map(
      (commandId) => ({
        changed_at: new Date(nowMs).toISOString(),
        valid_till: null,
        object_type: getCommandResponseStateObjectType(commandId),
        player: '@gazdazubb',
        state: JSON.stringify({ commandId, lastResponseAt: 'invalid' }),
      }),
    );

    await syncMessageSchedulerCommandResponses({
      logger,
      memory: createCommandResponseScheduleMemory(),
      nowMs,
      scheduler,
      states,
    });

    expect(scheduler.timed.list()).toEqual([
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousScout,
        nextAt: new Date(nowMs + 1),
      }),
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        nextAt: new Date(nowMs + 2001),
      }),
    ]);
  });

  test('rereads current buffs when calculating each next fishing cycle', async () => {
    const firstResponseMs = Date.parse('2026-07-30T20:00:00.000Z');
    const secondResponseMs = firstResponseMs + 300_000;
    const scheduler = new MessageScheduler(
      db,
      logger,
      (): number => secondResponseMs,
    );
    const memory = createCommandResponseScheduleMemory();
    let cooldownBuffValue = 30;
    let readCount = 0;
    const findCurrentBuffs = (): CurrentBuffRow[] => {
      readCount += 1;
      return [
        {
          buff_source: 'boat',
          buff_type: 'cooldown',
          buff_operation: 'percent' as const,
          buff_value: cooldownBuffValue,
        },
      ];
    };
    await syncMessageSchedulerCommandResponses({
      findCurrentBuffs,
      logger,
      memory,
      nowMs: firstResponseMs,
      scheduler,
      states: createFishingResponseStates(firstResponseMs),
    });
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        nextAt: new Date(firstResponseMs + 210_000),
      }),
    );

    cooldownBuffValue = 50;
    await syncMessageSchedulerCommandResponses({
      findCurrentBuffs,
      logger,
      memory,
      nowMs: secondResponseMs,
      scheduler,
      states: createFishingResponseStates(secondResponseMs),
    });

    expect(readCount).toBe(2);
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        nextAt: new Date(secondResponseMs + 150_000),
      }),
    );
  });

  test('corrects an early scout retry and issues one idempotent filler within 30 seconds', async () => {
    const nowMs = Date.parse('2026-07-28T19:46:53.305Z');
    const nextAllowedAt = new Date(nowMs + 19_000).toISOString();
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const states = [
      {
        changed_at: new Date(nowMs).toISOString(),
        valid_till: null,
        object_type: getCommandResponseStateObjectType(SocialCommands.SCOUT),
        player: '@gazdazubb',
        state: JSON.stringify({
          commandId: SocialCommands.SCOUT,
          lastResponseAt: new Date(nowMs).toISOString(),
          nextAllowedAt,
        }),
      },
    ];

    for (let run = 0; run < 2; run += 1) {
      await syncMessageSchedulerCommandResponses({
        logger,
        memory: createCommandResponseScheduleMemory(),
        nowMs,
        scheduler,
        states,
      });
    }

    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousScout,
        nextAt: new Date(nowMs + 19_000),
      }),
    );
    expect(scheduler.urgent.list()).toHaveLength(1);
    expect(FILLER_COMMANDS).toContain(
      scheduler.urgent.list()[0]?.message as (typeof FILLER_COMMANDS)[number],
    );
  });

  test('does not issue a filler when the corrected scout is over 30 seconds away', async () => {
    const nowMs = Date.parse('2026-07-28T19:46:53.305Z');
    const scheduler = new MessageScheduler(db, logger, () => nowMs);

    await syncMessageSchedulerCommandResponses({
      logger,
      memory: createCommandResponseScheduleMemory(),
      nowMs,
      scheduler,
      states: [
        {
          changed_at: new Date(nowMs).toISOString(),
          valid_till: null,
          object_type: getCommandResponseStateObjectType(SocialCommands.SCOUT),
          player: '@gazdazubb',
          state: JSON.stringify({
            commandId: SocialCommands.SCOUT,
            lastResponseAt: new Date(nowMs).toISOString(),
            nextAllowedAt: new Date(nowMs + 31_000).toISOString(),
          }),
        },
      ],
    });

    expect(scheduler.urgent.list()).toEqual([]);
  });

  test('schedules shore fishing only while shore activity is eligible', async () => {
    const nowMs = Date.parse('2026-08-18T10:00:00.000Z');
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();

    await syncMessageSchedulerCommandResponses({
      fishingContext: { position: 'shore', shoreEligible: true },
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({
        id: PERMANENT_SCHEDULE_IDS.continuousFishing,
        message: expect.objectContaining({ requiredPosition: 'shore' }),
      }),
    );

    await syncMessageSchedulerCommandResponses({
      fishingContext: { position: 'shore', shoreEligible: false },
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    expect(
      scheduler.timed
        .list()
        .some(({ id }) => id === PERMANENT_SCHEDULE_IDS.continuousFishing),
    ).toBe(false);
  });

  test('suppresses unknown-position fishing and recreates schedules across positions', async () => {
    const nowMs = Date.parse('2026-08-18T10:00:00.000Z');
    const scheduler = new MessageScheduler(db, logger, () => nowMs);
    const memory = createCommandResponseScheduleMemory();

    await syncMessageSchedulerCommandResponses({
      fishingContext: { position: 'unknown', shoreEligible: true },
      logger,
      memory,
      nowMs,
      scheduler,
      states: [],
    });
    expect(
      scheduler.timed
        .list()
        .some(({ id }) => id === PERMANENT_SCHEDULE_IDS.continuousFishing),
    ).toBe(false);

    for (const position of ['water', 'shore'] as const) {
      await syncMessageSchedulerCommandResponses({
        fishingContext: { position, shoreEligible: true },
        logger,
        memory,
        nowMs,
        scheduler,
        states: [],
      });
      expect(scheduler.timed.list()).toContainEqual(
        expect.objectContaining({
          id: PERMANENT_SCHEDULE_IDS.continuousFishing,
          message: expect.objectContaining({ requiredPosition: position }),
        }),
      );
    }
  });
});
