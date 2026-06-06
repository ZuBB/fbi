import { Database } from 'bun:sqlite';
import { runtimeConfig } from '../../shared/config/runtime.js';

const options = { create: true, strict: true };
const { filePath } = runtimeConfig.sqlite;

export function createDatabase() {
  const db = new Database(filePath, options);

  db.run('PRAGMA journal_mode = WAL;');
  db.run('PRAGMA synchronous = NORMAL;');
  db.run('PRAGMA busy_timeout = 5000;');

  return db;
}
