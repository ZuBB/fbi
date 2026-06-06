import type { Database } from 'bun:sqlite';

import type { LoggerInstance } from '../services/logger.js';

export type ServiceDependencies = {
  db: Database;
  logger: LoggerInstance;
};
