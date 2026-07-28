import { getLogger } from '@logtape/logtape';
import { ensureDirectory, initializeLogging, runtimeConfig, shutdownLogging } from '../../shared/index.js';
import { closeDatabase, createDatabase } from './client.js';
import { runDatabaseMigrations } from './migrate.js';

const MIGRATION_VALUE = 'migration';


const logger = getLogger(['fishingfarm', 'system']);

async function main(): Promise<void> {
  await initializeLogging({ serviceName: MIGRATION_VALUE });
  logger.info('Using sqlite db', { databasePath: runtimeConfig.sqlite.relpath, event: 'database.selected' });
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();
  let exitCode = 0;

  try {
    logger.info('Applying sqlite migrations', { event: 'database.migrations.applying' });
    runDatabaseMigrations(db);
    logger.info('Applied sqlite migrations', { event: 'database.migrations.applied' });
  } catch (error) {
    exitCode = 1;
    logger.fatal('Failed to apply sqlite migrations', { event: 'database.migrations.failed', error });
  } finally {
    await shutdownLogging();
    closeDatabase(db);
  }

  if (exitCode !== 0) process.exit(exitCode);
}

main().catch(async (error): Promise<never> => {
  logger.fatal('Migration bootstrap failed', { event: 'database.migrations.bootstrap_failed', error });
  await shutdownLogging();
  process.exit(1);
});
