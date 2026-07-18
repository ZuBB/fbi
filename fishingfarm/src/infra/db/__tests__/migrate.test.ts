import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';

import { closeDatabase, createDrizzleDatabase, type AppDatabase } from '../client.js';
import { getPendingDatabaseMigrationNames, runDatabaseMigrations } from '../migrate.js';

const hasTable = (sqlite: Database, tableName: string): boolean => {
  return sqlite
    .query<{ name: string }, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?1
    `)
    .get(tableName) !== null;
};

const getColumnNames = (sqlite: Database, tableName: string): string[] => {
  return sqlite
    .query<{ name: string }, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row): string => row.name);
};

describe('runDatabaseMigrations', (): void => {
  let db: AppDatabase | null = null;

  afterEach((): void => {
    if (db) {
      closeDatabase(db);
      db = null;
    }
  });

  test('creates the current schema for a clean database', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'chat_messages')).toBe(false);
    expect(hasTable(db.$client, 'auth_credentials')).toBe(true);
    expect(hasTable(db.$client, 'goods')).toBe(true);
    expect(hasTable(db.$client, 'goods_catalog')).toBe(true);
    expect(hasTable(db.$client, 'goods_catalog_candidates')).toBe(true);
    expect(hasTable(db.$client, 'weather_history')).toBe(true);
    expect(hasTable(db.$client, 'weather_condition_stats')).toBe(true);
    expect(hasTable(db.$client, 'weather_buff_stats')).toBe(true);
    expect(getColumnNames(db.$client, 'weather_history')).toEqual([
      'interval',
      'details',
      'is_blank',
    ]);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
    expect(getColumnNames(db.$client, 'goods')).toContain('internal_name');
    expect(getColumnNames(db.$client, 'goods')).not.toContain('name');
    expect(getColumnNames(db.$client, 'goods_catalog')[0]).toBe('id');
    expect(getColumnNames(db.$client, 'goods_catalog')).toContain('note');
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'first_seen_in',
    );
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'note',
    );
    expect(
      db.$client.query<{ buff_value: number }, []>(`
        SELECT buff_value FROM current_buffs
        WHERE buff_source = 'location' AND buff_type = 'money'
      `).get()?.buff_value,
    ).toBe(25);
    expect(
      db.$client.query<{ spot_name: string }, []>(`
        SELECT spot_name FROM buff_history WHERE ended_at IS NULL
      `).get()?.spot_name,
    ).toBe('Затонулий корабель');
  });

  test('reports pending migrations without modifying the database', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    const pending = getPendingDatabaseMigrationNames(db);

    expect(pending.length).toBeGreaterThan(0);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(false);

    runDatabaseMigrations(db);

    expect(getPendingDatabaseMigrationNames(db)).toEqual([]);
  });

  test('preserves current-schema app tables and removes old schema_migrations', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('DROP TABLE __drizzle_migrations');
    db.$client.run(`
      CREATE TABLE schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'chat_messages')).toBe(false);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
    expect(hasTable(db.$client, 'schema_migrations')).toBe(false);
  });

  test('repairs goods table created before price and internal_name existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE goods (
        id integer PRIMARY KEY AUTOINCREMENT,
        name text NOT NULL,
        quantity integer DEFAULT 0 NOT NULL,
        owned_by text NOT NULL,
        observed_at text NOT NULL
      )
    `);
    db.$client.run(`
      INSERT INTO goods (name, quantity, owned_by, observed_at)
      VALUES ('Гриб', 3, 'bot', '2026-07-08T10:00:00.000Z')
    `);

    runDatabaseMigrations(db);

    const columns = getColumnNames(db.$client, 'goods');

    expect(columns).toContain('price');
    expect(columns).toContain('internal_name');
    expect(columns).not.toContain('name');
    expect(
      db.$client
        .query<{ internal_name: string }, []>(`
          SELECT internal_name
          FROM goods
        `)
        .get(),
    ).toEqual({ internal_name: 'mushroom' });
  });

  test('seeds goods catalog and reviewed candidate rows', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    runDatabaseMigrations(db);

    const rows = db.$client
      .query<
        {
          internal_name: string;
          icon: string | null;
          external_name: string;
          note: string | null;
        },
        []
      >(`
        SELECT internal_name, icon, external_name, note
        FROM goods_catalog
        WHERE internal_name IN ('sea_salt', 'manor_flint')
        ORDER BY internal_name
      `)
      .all();
    const rowCount = db.$client
      .query<{ count: number }, []>(`
        SELECT COUNT(*) AS count
        FROM goods_catalog
      `)
      .get();
    const candidateRowCount = db.$client
      .query<{ count: number }, []>(`
        SELECT COUNT(*) AS count
        FROM goods_catalog_candidates
      `)
      .get();
    const candidate = db.$client
      .query<
        {
          candidate_key: string;
          icon: string;
          raw_segment: string;
          seen_count: number;
        },
        []
      >(`
        SELECT candidate_key, icon, raw_segment, seen_count
        FROM goods_catalog_candidates
        WHERE candidate_key = 'inventory|🪨|'
      `)
      .get();

    expect(rowCount?.count).toBe(35);
    expect(candidateRowCount?.count).toBe(14);
    expect(candidate).toEqual({
      candidate_key: 'inventory|🪨|',
      icon: '🪨',
      raw_segment: '🪨3',
      seen_count: 2,
    });
    expect(rows).toEqual([
      {
        internal_name: 'manor_flint',
        icon: null,
        external_name: 'кремінь',
        note: 'дивний кремінь №2 з шахти',
      },
      {
        internal_name: 'sea_salt',
        icon: '🧂',
        external_name: 'Морська сіль',
        note: null,
      },
    ]);
  });

  test('repairs goods catalog tables created before id and first_seen_in existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE goods_catalog (
        internal_name text PRIMARY KEY NOT NULL,
        icon text,
        external_name text,
        created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL,
        updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);
    db.$client.run(`
      INSERT INTO goods_catalog (internal_name, icon, external_name)
      VALUES ('mushroom', '🍄', 'Гриб')
    `);
    db.$client.run(`
      CREATE TABLE goods_catalog_candidates (
        id integer PRIMARY KEY AUTOINCREMENT,
        candidate_key text NOT NULL,
        icon text,
        external_name text,
        raw_segment text NOT NULL,
        message_type text NOT NULL,
        first_seen_at text NOT NULL,
        last_seen_at text NOT NULL,
        seen_count integer DEFAULT 1 NOT NULL
      )
    `);

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'goods_catalog')[0]).toBe('id');
    expect(getColumnNames(db.$client, 'goods_catalog')).toContain('note');
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'first_seen_in',
    );
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'note',
    );
    expect(
      db.$client
        .query<{ internal_name: string; icon: string; external_name: string }, []>(`
          SELECT internal_name, icon, external_name
          FROM goods_catalog
        `)
        .get(),
    ).toEqual({
      internal_name: 'mushroom',
      icon: '🍄',
      external_name: 'Гриб',
    });
  });

  test('repairs outgoing messages created before skip_command_sending existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('ALTER TABLE outgoing_messages DROP COLUMN skip_command_sending');

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'outgoing_messages')).toContain(
      'skip_command_sending',
    );
    const column = db.$client
      .query<
        { name: string; notnull: number; dflt_value: string | null },
        []
      >('PRAGMA table_info(outgoing_messages)')
      .all()
      .find(({ name }): boolean => name === 'skip_command_sending');
    expect(column).toMatchObject({ notnull: 1, dflt_value: '0' });
  });

  test('rejects an older partial custom schema', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE states (
        changed_at TEXT NOT NULL,
        valid_till TEXT NOT NULL,
        object_type TEXT NOT NULL,
        state TEXT NOT NULL
      )
    `);

    expect((): void => runDatabaseMigrations(db!)).toThrow(
      /SQLite schema is older than the Drizzle baseline/,
    );
  });
});
