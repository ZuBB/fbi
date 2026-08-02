import { Database } from 'bun:sqlite';

import { drizzle, type SQLiteBunDatabase } from 'drizzle-orm/bun-sqlite';

const PRAGMA_JOURNAL_MODE_WAL_VALUE = 'PRAGMA journal_mode = WAL;';
const PRAGMA_SYNCHRONOUS_NORMAL_VALUE = 'PRAGMA synchronous = NORMAL;';
const PRAGMA_BUSY_TIMEOUT_5000_VALUE = 'PRAGMA busy_timeout = 5000;';

import { runtimeConfig } from '../../shared/config/runtime.js';

const options = { create: true, strict: true };
const { filePath } = runtimeConfig.sqlite;

export type AppDatabase = SQLiteBunDatabase & {
  $client: Database;
};

export function createDrizzleDatabase(sqlite: Database): AppDatabase {
  return drizzle({ client: sqlite });
}

export function createDatabase(): AppDatabase {
  const sqlite = new Database(filePath, options);

  sqlite.run(PRAGMA_JOURNAL_MODE_WAL_VALUE);
  sqlite.run(PRAGMA_SYNCHRONOUS_NORMAL_VALUE);
  sqlite.run(PRAGMA_BUSY_TIMEOUT_5000_VALUE);

  return createDrizzleDatabase(sqlite);
}

export function closeDatabase(db: AppDatabase): void {
  db.$client.close();
}
