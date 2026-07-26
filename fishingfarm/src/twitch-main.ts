import { getLogger } from '@logtape/logtape';
import { bootstrapTwitchRuntime } from './runtime/twitch-runtime.js';
import { initializeLogging, shutdownLogging } from './shared/index.js';

const logger = getLogger(['fishingfarm', 'system']);

async function main(): Promise<void> {
  await initializeLogging({ serviceName: 'twitch' });
  await bootstrapTwitchRuntime();
}

main().catch(async (error): Promise<never> => {
  logger.fatal('Twitch bootstrap failed', { event: 'runtime.twitch_bootstrap_failed', error });
  await shutdownLogging();
  process.exit(1);
});
