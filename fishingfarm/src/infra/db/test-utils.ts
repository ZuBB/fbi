import { Database } from 'bun:sqlite';

import {
  closeDatabase,
  createDrizzleDatabase,
  type AppDatabase,
} from './client.js';
import { runDatabaseMigrations } from './migrate.js';

export function createInMemoryDatabase(): AppDatabase {
  const db = createDrizzleDatabase(new Database(':memory:'));
  runDatabaseMigrations(db);

  return db;
}

export function closeInMemoryDatabase(db: AppDatabase): void {
  closeDatabase(db);
}
