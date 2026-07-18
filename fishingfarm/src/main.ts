import { bootstrapUnifiedRuntime } from './app.js';
import { getLogger } from '@logtape/logtape';
import { initializeLogging, shutdownLogging } from './shared/services/logger.js';

const logger = getLogger(['fishingfarm', 'system']);

async function main(): Promise<void> {
  await initializeLogging();
  await bootstrapUnifiedRuntime();
}

main().catch(async (error): Promise<never> => {
  logger.fatal('Bootstrap failed', { event: 'runtime.bootstrap_failed', error });
  await shutdownLogging();
  process.exit(1);
});
