import { bootstrapUnifiedRuntime } from './app.js';
import { createLogger } from './shared/services/logger.js';

const logger = createLogger('APP');

bootstrapUnifiedRuntime().catch((error) => {
  logger.error('Bootstrap failed', error);
  process.exit(1);
});
