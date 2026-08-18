import {
  bootstrapTwitchRuntime,
  TWITCH_VALUE,
} from './runtime/twitch-runtime.js';
import { initializeLogging, shutdownLogging } from './shared/index.js';

async function main(): Promise<void> {
  await initializeLogging({ serviceName: TWITCH_VALUE });
  await bootstrapTwitchRuntime();
}

main().catch(async (error): Promise<never> => {
  console.error(`Twitch bootstrap failed: ${String(error)}`);
  await shutdownLogging();
  process.exit(1);
});
