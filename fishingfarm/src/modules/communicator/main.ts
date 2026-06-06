import { ensureSchema, createDatabase } from '../../infra/db/index.js';
import { runtimeConfig, ensureDirectory, createLogger } from '../../shared/index.js';
import { createCommunicatorService } from './communicator-service.js';

const { filePath, dataDir } = runtimeConfig.sqlite;
const logger = createLogger('COMM');

async function bootstrap() {
  logger.info('Using sqlite db', filePath);
  await ensureDirectory(dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const service = createCommunicatorService({ db, logger });

  await service.start();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    logger.info('Shutting down communicator', { signal });

    try {
      await service.stop();
      db.close();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGHUP', () => void shutdown('SIGHUP'));
  process.once('SIGUSR2', () => void shutdown('SIGUSR2'));
}

bootstrap().catch((error) => {
  logger.error('Bootstrap failed', error);
  process.exit(1);
});
