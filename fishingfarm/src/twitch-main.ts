import { bootstrapTwitchRuntime, TWITCH_VALUE } from './runtime/twitch-runtime.js';
import { getSystemLogger, initializeLogging, shutdownLogging } from './shared/index.js';

const logger = getSystemLogger();

async function main(): Promise<void> {
  await initializeLogging({ serviceName: TWITCH_VALUE });
  await bootstrapTwitchRuntime();
}

main().catch(async (error): Promise<never> => {
  logger.fatal(`Twitch bootstrap failed: ${String(error)}`);
  await shutdownLogging();
  process.exit(1);
});
