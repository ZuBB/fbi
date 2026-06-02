import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { DatabaseSchema } from './schema.js';

export function createDatabase() {
  return new Kysely<DatabaseSchema>({
    dialect: new SqliteDialect({
      database: new Database(runtimeConfig.sqlite.filePath),
    }),
  });
}
