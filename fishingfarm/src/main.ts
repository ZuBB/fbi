import { createMainService } from './modules/control/main-service.js';

async function bootstrap() {
  const service = createMainService();
  await service.start();

  const shutdown = async () => {
    await service.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('[main] bootstrap failed', error);
  process.exit(1);
});
