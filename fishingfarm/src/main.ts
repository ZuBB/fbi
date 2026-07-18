import { bootstrapUnifiedRuntime } from './app.js';
import { createLogger, flushLoggers } from './shared/services/logger.js';

const logger = createLogger('system');

bootstrapUnifiedRuntime().catch((error) => {
  logger.fatal({ event: 'runtime.bootstrap_failed', error }, 'Bootstrap failed');
  void flushLoggers().finally((): never => process.exit(1));
});
