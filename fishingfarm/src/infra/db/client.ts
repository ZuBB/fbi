import { Database } from 'bun:sqlite';
import { drizzle, type SQLiteBunDatabase } from 'drizzle-orm/bun-sqlite';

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

  sqlite.run('PRAGMA journal_mode = WAL;');
  sqlite.run('PRAGMA synchronous = NORMAL;');
  sqlite.run('PRAGMA busy_timeout = 5000;');

  return createDrizzleDatabase(sqlite);
}

export function closeDatabase(db: AppDatabase): void {
  db.$client.close();
}
