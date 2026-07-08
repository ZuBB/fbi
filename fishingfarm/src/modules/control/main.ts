import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/services/logger.js';
import { createControlService } from './control-service.js';

const logger = createLogger(runtimeConfig.main.name);

async function bootstrap() {
  const service = createControlService({ logger });
  await service.start();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;

    try {
      await service.stop();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

bootstrap().catch((error) => {
  logger.error('Bootstrap failed', error);
  process.exit(1);
});
