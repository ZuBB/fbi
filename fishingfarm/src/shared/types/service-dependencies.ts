import type { LoggerInstance } from '../services/logger.js';
import type { AppDatabase } from '../../infra/db/client.js';

export type ServiceDependencies = {
  db: AppDatabase;
  logger: LoggerInstance;
};
