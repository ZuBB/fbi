import { getLogger } from '@logtape/logtape';

import {
  ensureDirectory,
  initializeLogging,
  runtimeConfig,
  shutdownLogging,
} from '../../shared/index.js';
import { closeDatabase, createDatabase } from './client.js';
import {
  getPendingDatabaseMigrationNames,
  runDatabaseMigrations,
} from './migrate.js';

const MIGRATION_VALUE = 'migration';

const logger = getLogger(['fishingfarm', 'system']);

async function main(): Promise<void> {
  await initializeLogging({ serviceName: MIGRATION_VALUE });
  logger.info(`Using sqlite db: ${runtimeConfig.sqlite.relpath}`);
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();
  let exitCode = 0;

  try {
    const pendingMigrations = getPendingDatabaseMigrationNames(db);

    if (pendingMigrations.length === 0) {
      logger.info('No pending sqlite migrations');
    } else {
      logger.info(
        `Applying sqlite migrations: ${pendingMigrations.join(', ')}`,
      );
    }

    runDatabaseMigrations(db);

    if (pendingMigrations.length > 0) {
      logger.info(`Applied sqlite migrations: ${pendingMigrations.join(', ')}`);
    }
  } catch (error) {
    exitCode = 1;
    logger.fatal(`Failed to apply sqlite migrations: ${String(error)}`);
  } finally {
    await shutdownLogging();
    closeDatabase(db);
  }

  if (exitCode !== 0) process.exit(exitCode);
}

main().catch(async (error): Promise<never> => {
  logger.fatal(`Migration bootstrap failed: ${String(error)}`);
  await shutdownLogging();
  process.exit(1);
});
