import type { Logger } from '../services/logger.js';
import type { AppDatabase } from '../../infra/db/client.js';

export type ServiceDependencies = {
  db: AppDatabase;
  logger: Logger;
};
