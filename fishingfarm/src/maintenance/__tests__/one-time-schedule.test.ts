import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { AppDatabase } from '../../infra/db/client.js';
import { scheduledActions } from '../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../infra/db/test-utils.js';
import { inspectOneTimeSchedule } from '../one-time-schedule-inspection.js';
import {
  expandOneTimeSchedule,
  importOneTimeSchedule,
  parseOneTimeSchedulePlan,
} from '../one-time-schedule.js';

const now = new Date('2026-08-01T00:00:00.000Z');
const validPlan = {
  version: 1,
  id: 'test-plan',
  batches: [
    {
      id: 'batch-one',
      at: '2026-08-01T03:00:00+02:00',
      intervalSeconds: 3,
      filler: 'гайд',
      commands: ['one', 'two', 'three'],
    },
  ],
};

describe('one-time schedule maintenance importer', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = createInMemoryDatabase();
  });
  afterEach(() => closeInMemoryDatabase(db));

  test('expands fillers between commands with the requested interval', () => {
    const plan = parseOneTimeSchedulePlan(validPlan);
    const actions = expandOneTimeSchedule(plan, now);

    expect(actions.map(({ message }) => message)).toEqual([
      'one',
      'гайд',
      'two',
      'гайд',
      'three',
    ]);
    expect(actions.map(({ at }) => at.toISOString())).toEqual([
      '2026-08-01T01:00:00.000Z',
      '2026-08-01T01:00:03.000Z',
      '2026-08-01T01:00:06.000Z',
      '2026-08-01T01:00:09.000Z',
      '2026-08-01T01:00:12.000Z',
    ]);
  });

  test('expands the initial garden and buffs plan to the exact timeline', () => {
    const filename = path.resolve(
      process.cwd(),
      'maintenance/plans/2026-08-01-garden-buffs.json',
    );
    const input = JSON.parse(readFileSync(filename, 'utf8')) as unknown;
    const actions = expandOneTimeSchedule(parseOneTimeSchedulePlan(input), now);

    expect(actions).toHaveLength(31);
    expect(
      actions
        .filter(({ message }) => message === 'врожай')
        .map(({ at }) => at.toISOString()),
    ).toEqual([
      '2026-08-01T04:04:14.000Z',
      '2026-08-01T05:05:35.000Z',
      '2026-08-01T07:06:56.000Z',
    ]);
    expect(
      actions
        .filter(({ message }) => message === 'посадити помідор')
        .map(({ at }) => at.toISOString()),
    ).toEqual([
      '2026-08-01T05:05:38.000Z',
      '2026-08-01T05:05:44.000Z',
      '2026-08-01T05:05:50.000Z',
      '2026-08-01T05:05:56.000Z',
    ]);
    expect(
      actions
        .filter(({ message }) => message === 'зварити швидкості')[0]
        ?.at.toISOString(),
    ).toBe('2026-08-01T05:28:09.000Z');
    expect(actions.at(-1)).toMatchObject({
      message: 'посадити гарбуз',
      at: new Date('2026-08-01T07:07:17.000Z'),
    });
  });

  test('expands the August 2 plan to the agreed twelve actions', () => {
    const filename = path.resolve(
      process.cwd(),
      'maintenance/plans/2026-08-02-garden-buffs.json',
    );
    const input = JSON.parse(readFileSync(filename, 'utf8')) as unknown;
    const actions = expandOneTimeSchedule(
      parseOneTimeSchedulePlan(input),
      new Date('2026-08-01T23:00:00.000Z'),
    );

    expect(
      actions.map(({ at, message }) => [at.toISOString(), message]),
    ).toEqual([
      ['2026-08-02T01:09:01.000Z', 'зварити швидкості'],
      ['2026-08-02T03:31:01.000Z', 'врожай'],
      ['2026-08-02T03:31:04.000Z', 'посадити часник'],
      ['2026-08-02T03:31:07.000Z', 'гайд'],
      ['2026-08-02T03:31:10.000Z', 'посадити помідор'],
      ['2026-08-02T03:31:13.000Z', 'гайд'],
      ['2026-08-02T03:31:16.000Z', 'посадити часник'],
      ['2026-08-02T03:31:19.000Z', 'гайд'],
      ['2026-08-02T03:31:22.000Z', 'посадити помідор'],
      ['2026-08-02T05:07:01.000Z', 'зварити швидкості'],
      ['2026-08-02T05:07:04.000Z', 'гайд'],
      ['2026-08-02T05:07:07.000Z', 'зварити швидкості'],
    ]);
  });

  test('persists one-time actions atomically and rejects a repeated plan', () => {
    expect(importOneTimeSchedule(db, validPlan, now)).toHaveLength(5);
    const rows = db.select().from(scheduledActions).all();
    expect(rows).toHaveLength(5);
    expect(rows.every(({ schedule_type }) => schedule_type === 'once')).toBe(
      true,
    );
    expect(
      rows.every(({ missed_policy }) => missed_policy === 'omit-stale'),
    ).toBe(true);

    expect(() => importOneTimeSchedule(db, validPlan, now)).toThrow(
      'Plan test-plan was already imported',
    );
    expect(db.select().from(scheduledActions).all()).toHaveLength(5);
  });

  test('inspects imported definitions by plan id', () => {
    importOneTimeSchedule(db, validPlan, now);

    const inspection = inspectOneTimeSchedule(db, 'test-plan');

    expect(inspection.definitions).toHaveLength(5);
    expect(inspection.deliveries).toHaveLength(0);
    expect(inspection.attempts).toHaveLength(0);
    expect(
      inspection.definitions.every(({ status }) => status === 'active'),
    ).toBe(true);
  });

  test.each([
    ['unsupported version', { ...validPlan, version: 2 }],
    ['unsafe plan id', { ...validPlan, id: 'Bad id' }],
    ['empty batches', { ...validPlan, batches: [] }],
    [
      'offset-free time',
      {
        ...validPlan,
        batches: [{ ...validPlan.batches[0], at: '2026-08-01T03:00:00' }],
      },
    ],
    [
      'invalid interval',
      {
        ...validPlan,
        batches: [{ ...validPlan.batches[0], intervalSeconds: 0 }],
      },
    ],
    [
      'empty command',
      {
        ...validPlan,
        batches: [{ ...validPlan.batches[0], commands: [' '] }],
      },
    ],
    [
      'duplicate batch ids',
      {
        ...validPlan,
        batches: [validPlan.batches[0], validPlan.batches[0]],
      },
    ],
  ])('rejects %s without writing', (_label, input) => {
    expect(() => importOneTimeSchedule(db, input, now)).toThrow();
    expect(db.select().from(scheduledActions).all()).toHaveLength(0);
  });

  test('rejects a plan containing an action that is no longer in the future', () => {
    expect(() =>
      importOneTimeSchedule(
        db,
        validPlan,
        new Date('2026-08-01T01:00:00.000Z'),
      ),
    ).toThrow('Scheduled action is not in the future');
    expect(db.select().from(scheduledActions).all()).toHaveLength(0);
  });
});
