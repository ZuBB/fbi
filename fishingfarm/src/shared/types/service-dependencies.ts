import type { AppDatabase } from '../../infra/db/client.js';
import type { Logger } from '../services/logger.js';

export type ServiceDependencies = {
  db: AppDatabase;
  logger: Logger;
};
