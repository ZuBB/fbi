import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';

import { closeDatabase, createDrizzleDatabase, type AppDatabase } from '../client.js';
import { runDatabaseMigrations } from '../migrate.js';

const hasTable = (sqlite: Database, tableName: string) => {
  return sqlite
    .query<{ name: string }, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?1
    `)
    .get(tableName) !== null;
};

const getColumnNames = (sqlite: Database, tableName: string) => {
  return sqlite
    .query<{ name: string }, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row) => row.name);
};

describe('runDatabaseMigrations', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) {
      closeDatabase(db);
      db = null;
    }
  });

  test('creates the current schema for a clean database', () => {
    db = createDrizzleDatabase(new Database(':memory:'));

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'chat_messages')).toBe(true);
    expect(hasTable(db.$client, 'auth_credentials')).toBe(true);
    expect(hasTable(db.$client, 'goods')).toBe(true);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
  });

  test('preserves current-schema app tables and removes old schema_migrations', () => {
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

    expect(hasTable(db.$client, 'chat_messages')).toBe(true);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
    expect(hasTable(db.$client, 'schema_migrations')).toBe(false);
  });

  test('repairs goods table created before price existed', () => {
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

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'goods')).toContain('price');
  });

  test('rejects an older partial custom schema', () => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE states (
        changed_at TEXT NOT NULL,
        valid_till TEXT NOT NULL,
        object_type TEXT NOT NULL,
        state TEXT NOT NULL
      )
    `);

    expect(() => runDatabaseMigrations(db!)).toThrow(
      /SQLite schema is older than the Drizzle baseline/,
    );
  });
});
