import { Database } from 'bun:sqlite';

import { runtimeConfig } from '../../shared/config/runtime.js';

export function createDatabase() {
  const db = new Database(runtimeConfig.sqlite.filePath, {
    create: true,
    strict: true,
  });

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  return db;
}
