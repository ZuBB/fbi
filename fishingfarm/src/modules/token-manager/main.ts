import { runtimeConfig, ensureDirectory, createLogger } from '../../shared/index.js';
import { ensureSchema, createDatabase } from '../../infra/db/index.js';
import { createTokenManagerService } from './token-manager-service.js';

const logger = createLogger('AUTH');
const { relpath, dataDir } = runtimeConfig.sqlite;

async function bootstrap() {
  logger.info('Using sqlite db', relpath);
  await ensureDirectory(dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const service = createTokenManagerService({ db, logger });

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
