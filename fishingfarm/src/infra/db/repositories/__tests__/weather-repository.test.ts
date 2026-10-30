import { afterEach, describe, expect, test } from 'bun:test';

import type { WeatherMeaningState } from '../../../../shared/protocol/weather.js';
import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { BuffsRepository } from '../buffs-repository.js';
import { WeatherRepository } from '../weather-repository.js';

const PLAYER = '@gazdazubb';

const state = (
  condition: WeatherMeaningState['condition'],
  effects: WeatherMeaningState['effects'],
): WeatherMeaningState => ({
  condition,
  weatherBriefly: condition,
  duration: 60,
  effects,
});

describe('WeatherRepository', () => {
  let db: AppDatabase | null = null;
  afterEach(() => {
    if (db) closeInMemoryDatabase(db);
    db = null;
  });

  test('records once per UTC interval and derives signed statistics', () => {
    db = createInMemoryDatabase();
    const repository = new WeatherRepository(db);
    expect(
      repository.record(
        '2026-01-01T10:00:20.000Z',
        state('rain', { 'chance-to-catch': 30, rareness: 19 }),
      ),
    ).toBe(true);
    expect(
      repository.record('2026-01-01T10:40:00.000Z', state('clear', {})),
    ).toBe(false);

    expect(repository.findConditionStats()).toEqual([
      {
        hour: 11,
        condition: 'rain',
        occurred: 1,
        occurredPercentage: 100,
        blanks: 0,
        blankPercentage: 0,
      },
    ]);
    expect(
      db.$client
        .query<{ details: string }, []>('SELECT details FROM weather_history')
        .get()?.details,
    ).toBe(
      JSON.stringify({
        condition: 'rain',
        buffs: { 'chance-to-catch': 30, rareness: 19 },
      }),
    );
    expect(repository.findBuffStats()).toEqual([
      {
        hour: 11,
        buffType: 'chance-to-catch',
        occurred: 1,
        blanks: 0,
        avgBuffValue: 30,
        minBuffValue: 30,
        maxBuffValue: 30,
      },
      {
        hour: 11,
        buffType: 'curse',
        occurred: 0,
        blanks: 1,
        avgBuffValue: null,
        minBuffValue: null,
        maxBuffValue: null,
      },
      {
        hour: 11,
        buffType: 'rareness',
        occurred: 1,
        blanks: 0,
        avgBuffValue: 19,
        minBuffValue: 19,
        maxBuffValue: 19,
      },
    ]);
  });

  test('updates min, max, and average without writing weather snapshots', () => {
    db = createInMemoryDatabase();
    const repository = new WeatherRepository(db);
    repository.record(
      '2026-01-01T10:00:00.000Z',
      state('rain', { 'chance-to-catch': 30 }),
    );
    repository.record(
      '2026-01-02T10:00:00.000Z',
      state('snow', { 'chance-to-catch': -10 }),
    );
    repository.record('2026-01-03T10:00:00.000Z', state('clear', {}));

    expect(
      repository
        .findBuffStats()
        .find((row) => row.buffType === 'chance-to-catch'),
    ).toEqual({
      hour: 11,
      buffType: 'chance-to-catch',
      occurred: 2,
      blanks: 1,
      avgBuffValue: 10,
      minBuffValue: -10,
      maxBuffValue: 30,
    });
    const current = db.$client
      .query<{ buff_type: string; buff_value: number }, []>(`
      SELECT buff_type, buff_value FROM buffs_snapshot WHERE buff_source = 'weather'
    `)
      .all();
    expect(current).toEqual([]);
  });

  test('projects supported positive weather buffs until the next interval', () => {
    db = createInMemoryDatabase();
    const weather = new WeatherRepository(db);
    const buffs = new BuffsRepository(db);
    weather.record(
      '2026-01-01T10:00:20.000Z',
      state('rain', {
        'chance-to-catch': 30,
        rareness: 19,
        curse: -10,
      }),
    );

    expect(
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T10:59:59.999Z')),
    ).toEqual([
      {
        buff_source: 'weather',
        buff_type: 'chance-to-catch',
        buff_operation: 'percent',
        buff_value: 30,
      },
      {
        buff_source: 'weather',
        buff_type: 'rareness',
        buff_operation: 'percent',
        buff_value: 19,
      },
    ]);
    expect(
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T11:00:00.000Z')),
    ).toEqual([]);
  });

  test('newest blank or malformed interval suppresses older weather buffs', () => {
    db = createInMemoryDatabase();
    const weather = new WeatherRepository(db);
    const buffs = new BuffsRepository(db);
    weather.record('2026-01-01T10:00:20.000Z', state('rain', { rareness: 19 }));
    weather.record('2026-01-01T11:00:20.000Z', state('clear', {}));

    expect(
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T11:30:00.000Z')),
    ).toEqual([]);

    db.$client.run(`INSERT INTO weather_history (interval, details, is_blank)
      VALUES ('2026-01-01T12:00:00.000Z', 'not-json', 0)`);
    expect(() =>
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T12:30:00.000Z')),
    ).not.toThrow();
    expect(
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T12:30:00.000Z')),
    ).toEqual([]);
  });

  test('filters invalid weather entries without affecting other sources', () => {
    db = createInMemoryDatabase();
    const buffs = new BuffsRepository(db);
    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('equipment:rod', 'rareness', 'percent', 7)`);
    db.$client.run(`INSERT INTO weather_history (interval, details, is_blank)
      VALUES ('2026-01-01T10:00:00.000Z',
        '{"condition":"rain","buffs":{"rareness":20,"curse":0,"chance-to-catch":"30","unknown":50}}',
        0)`);

    expect(
      buffs.findAllCurrent(PLAYER, new Date('2026-01-01T10:30:00.000Z')),
    ).toEqual([
      {
        buff_source: 'equipment:rod',
        buff_type: 'rareness',
        buff_operation: 'percent',
        buff_value: 7,
      },
      {
        buff_source: 'weather',
        buff_type: 'rareness',
        buff_operation: 'percent',
        buff_value: 20,
      },
    ]);
  });

  test('combines weather with snapshot, consumable, and location buffs', () => {
    db = createInMemoryDatabase();
    const weather = new WeatherRepository(db);
    const buffs = new BuffsRepository(db);
    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('equipment:rod', 'rareness', 'percent', 7)`);
    db.$client.run(`INSERT INTO cooked_consumables_history
      (consumable_kind, recipe_id, buff_type, buff_value, stack_index,
       started_at, expires_at)
      VALUES ('meal', 'fish-soup', 'cooldown', 5, 1,
       '2099-01-01T10:00:00.000Z', '2099-01-01T11:00:00.000Z')`);
    db.$client.run(`INSERT INTO scouted_spots_history
      (spot_name, buffs, started_at, status)
      VALUES ('Lake', '[{"type":"money","value":15}]',
       '2099-01-01T10:00:00.000Z', 'active')`);
    weather.record('2099-01-01T10:00:20.000Z', state('fog', { rareness: 20 }));

    expect(
      buffs
        .findAllCurrent(PLAYER, new Date('2099-01-01T10:30:00.000Z'))
        .map((row) => row.buff_source),
    ).toEqual([
      'equipment:rod',
      'location',
      'recipes:meal:fish-soup:application-1:stack-1',
      'weather',
    ]);
  });

  test('weather projection reads do not mutate stored state', () => {
    db = createInMemoryDatabase();
    const weather = new WeatherRepository(db);
    const buffs = new BuffsRepository(db);
    weather.record('2026-01-01T10:00:20.000Z', state('fog', { rareness: 25 }));
    const before = db.$client
      .query<{ history: number; snapshots: number; stats: number }, []>(`SELECT
        (SELECT count(*) FROM weather_history) AS history,
        (SELECT count(*) FROM buffs_snapshot WHERE buff_source = 'weather')
          AS snapshots,
        (SELECT sum(occurred) FROM weather_condition_stats) AS stats`)
      .get();

    buffs.findAllCurrent(PLAYER, new Date('2026-01-01T10:30:00.000Z'));
    buffs.findCurrent('weather', new Date('2026-01-01T10:30:00.000Z'));

    const after = db.$client
      .query<{ history: number; snapshots: number; stats: number }, []>(`SELECT
        (SELECT count(*) FROM weather_history) AS history,
        (SELECT count(*) FROM buffs_snapshot WHERE buff_source = 'weather')
          AS snapshots,
        (SELECT sum(occurred) FROM weather_condition_stats) AS stats`)
      .get();
    expect(after).toEqual(before);
  });

  test('initializes min and max when a buff first occurs after blank observations', () => {
    db = createInMemoryDatabase();
    const repository = new WeatherRepository(db);
    repository.record('2026-01-01T10:00:00.000Z', state('clear', {}));
    repository.record(
      '2026-01-02T10:00:00.000Z',
      state('fog', { rareness: 80 }),
    );

    expect(
      repository.findBuffStats().find((row) => row.buffType === 'rareness'),
    ).toEqual({
      hour: 11,
      buffType: 'rareness',
      occurred: 1,
      blanks: 1,
      avgBuffValue: 80,
      minBuffValue: 80,
      maxBuffValue: 80,
    });
  });

  test('retains weather history without expiration', () => {
    db = createInMemoryDatabase();
    const repository = new WeatherRepository(db);
    const start = Date.parse('2026-01-01T00:00:00.000Z');
    for (let hour = 0; hour < 170; hour += 1) {
      repository.record(
        new Date(start + hour * 3_600_000).toISOString(),
        state('clear', {}),
      );
    }
    expect(
      db.$client
        .query<{ count: number }, []>(
          'SELECT COUNT(*) count FROM weather_history',
        )
        .get()?.count,
    ).toBe(170);
    const total = db.$client
      .query<{ count: number }, []>(
        'SELECT SUM(occurred) count FROM weather_condition_stats',
      )
      .get()?.count;
    expect(total).toBe(170);
  });

  test('rolls back a weather observation when statistics cannot be updated', () => {
    db = createInMemoryDatabase();
    db.$client.run(`
      CREATE TRIGGER reject_weather_stats BEFORE INSERT ON weather_condition_stats
      BEGIN SELECT RAISE(ABORT, 'forced statistics failure'); END
    `);
    const repository = new WeatherRepository(db);

    expect(() =>
      repository.record(
        '2026-01-01T10:00:00.000Z',
        state('rain', { rareness: 19 }),
      ),
    ).toThrow();

    expect(
      db.$client
        .query<{ count: number }, []>(
          'SELECT COUNT(*) AS count FROM weather_history',
        )
        .get()?.count,
    ).toBe(0);
  });
});
