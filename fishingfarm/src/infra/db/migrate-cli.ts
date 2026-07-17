import { closeDatabase } from './client.js';
import { runDatabaseMigrations } from './migrate.js';
import { createDatabase } from './client.js';
import { createLogger, ensureDirectory, runtimeConfig } from '../../shared/index.js';

const logger = createLogger('DB');

async function main(): Promise<void> {
  logger.info('Using sqlite db', runtimeConfig.sqlite.relpath);
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();

  try {
    logger.info('Applying sqlite migrations');
    runDatabaseMigrations(db);
    logger.info('Applied sqlite migrations');
  } finally {
    closeDatabase(db);
  }
}

main().catch((error): never => {
  logger.error('Failed to apply sqlite migrations', error);
  process.exit(1);
});
