import { afterEach, describe, expect, test } from 'bun:test';

import type { WeatherMeaningState } from '../../../../shared/protocol/weather.js';
import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { WeatherRepository } from '../weather-repository.js';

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

  test('updates min, max, average, blanks, and current weather buffs', () => {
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
      SELECT buff_type, buff_value FROM current_buffs WHERE buff_source = 'weather'
    `)
      .all();
    expect(current).toHaveLength(3);
    expect(current.every((row) => row.buff_value === 0)).toBe(true);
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

  test('uses Europe/Warsaw hour across DST and rebuilds legacy states idempotently', () => {
    db = createInMemoryDatabase();
    db.$client
      .query(
        `INSERT INTO states (changed_at, valid_till, object_type, player, state) VALUES (?1, NULL, 'weather', NULL, ?2)`,
      )
      .run(
        '2026-10-25T00:00:00.000Z',
        JSON.stringify({ weartherBriefly: 'Дощ', effects: { rare: 19 } }),
      );
    db.$client
      .query(
        `INSERT INTO states (changed_at, valid_till, object_type, player, state) VALUES (?1, NULL, 'weather', NULL, ?2)`,
      )
      .run(
        '2026-10-25T01:00:00.000Z',
        JSON.stringify({ weatherBriefly: 'Ясно', effects: {} }),
      );
    const repository = new WeatherRepository(db);
    repository.rebuildFromStates();
    repository.rebuildFromStates();

    const stats = repository.findConditionStats();
    expect(
      stats.map(({ hour, condition, occurred }) => ({
        hour,
        condition,
        occurred,
      })),
    ).toEqual([
      { hour: 2, condition: 'clear', occurred: 1 },
      { hour: 2, condition: 'rain', occurred: 1 },
    ]);
    expect(
      db.$client
        .query<{ count: number }, []>(
          'SELECT COUNT(*) count FROM weather_history',
        )
        .get()?.count,
    ).toBe(2);
  });

  test('does not recount a persisted interval when its history row is missing', () => {
    db = createInMemoryDatabase();
    const timestamp = '2026-01-01T00:10:00.000Z';
    db.$client
      .query(
        `INSERT INTO states (changed_at, valid_till, object_type, player, state) VALUES (?1, NULL, 'weather', NULL, ?2)`,
      )
      .run(timestamp, JSON.stringify(state('rain', { rareness: 19 })));
    const repository = new WeatherRepository(db);
    repository.rebuildFromStates();
    db.$client.run('DELETE FROM weather_history');

    expect(repository.record(timestamp, state('rain', { rareness: 19 }))).toBe(
      false,
    );
    expect(
      db.$client
        .query<{ count: number }, []>(
          'SELECT SUM(occurred) count FROM weather_condition_stats',
        )
        .get()?.count,
    ).toBe(1);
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
