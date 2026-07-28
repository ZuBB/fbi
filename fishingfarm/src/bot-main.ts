import { getLogger } from '@logtape/logtape';
import { bootstrapBotRuntime } from './runtime/bot-runtime.js';
import { initializeLogging, shutdownLogging } from './shared/index.js';

const BOT_VALUE = 'bot';


const logger = getLogger(['fishingfarm', 'system']);

async function main(): Promise<void> {
  await initializeLogging({ serviceName: BOT_VALUE });
  await bootstrapBotRuntime();
}

main().catch(async (error): Promise<never> => {
  logger.fatal('Bot bootstrap failed', { event: 'runtime.bot_bootstrap_failed', error });
  await shutdownLogging();
  process.exit(1);
});
