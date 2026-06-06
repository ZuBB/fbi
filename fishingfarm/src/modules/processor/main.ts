import { runtimeConfig, ensureDirectory, createLogger } from '../../shared/index.js';
import { createDatabase, ensureSchema } from '../../infra/db/index.js';
import { createProcessorService } from './processor-service.js';

const { dataDir, filePath } = runtimeConfig.sqlite;
const logger = createLogger('PROC');

async function bootstrap() {
  logger.info('Using sqlite db', filePath);
  await ensureDirectory(dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const service = createProcessorService({ db, logger });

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
