import { runtimeConfig } from './shared/config/runtime.js';
import { createListenerService } from './modules/chat/listener-service.js';

async function bootstrap() {
  const service = createListenerService();

  await service.start();

  const shutdown = async () => {
    await service.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('[listener] bootstrap failed', {
    host: runtimeConfig.host,
    port: runtimeConfig.listener.port,
    error,
  });
  process.exit(1);
});
