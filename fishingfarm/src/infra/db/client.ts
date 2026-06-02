import { Database } from 'bun:sqlite';

import { runtimeConfig } from '../../shared/config/runtime.js';

export function createDatabase() {
  return new Database(runtimeConfig.sqlite.filePath, {
    create: true,
    strict: true,
  });
}
