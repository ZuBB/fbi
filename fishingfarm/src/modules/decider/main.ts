import { runtimeConfig, createLogger, ensureDirectory } from '../../shared/index.js';
import { createDatabase, ensureSchema } from '../../infra/db/index.js';
import { createDeciderService } from './decider-service.js';

const { filePath, dataDir } = runtimeConfig.sqlite;
const logger = createLogger('DECIDER');

async function bootstrap() {
  logger.info('Using sqlite db', filePath);
  await ensureDirectory(dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const service = createDeciderService({ db, logger });

  await service.start();

  const shutdown = async () => {
    await service.stop();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  logger.error('Bootstrap failed', error);
  process.exit(1);
});
