import { createLogger, ensureDirectory, flushLoggers, runtimeConfig } from '../../shared/index.js';
import { closeDatabase, createDatabase } from './client.js';
import { runDatabaseMigrations } from './migrate.js';

const logger = createLogger('system');

async function main(): Promise<void> {
  logger.info({ databasePath: runtimeConfig.sqlite.relpath, event: 'database.selected' }, 'Using sqlite db');
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();
  let exitCode = 0;

  try {
    logger.info({ event: 'database.migrations.applying' }, 'Applying sqlite migrations');
    runDatabaseMigrations(db);
    logger.info({ event: 'database.migrations.applied' }, 'Applied sqlite migrations');
  } catch (error) {
    exitCode = 1;
    logger.fatal({ event: 'database.migrations.failed', error }, 'Failed to apply sqlite migrations');
  } finally {
    await flushLoggers();
    closeDatabase(db);
  }

  if (exitCode !== 0) process.exit(exitCode);
}

main().catch(async (error): Promise<never> => {
  logger.fatal({ event: 'database.migrations.bootstrap_failed', error }, 'Migration bootstrap failed');
  await flushLoggers();
  process.exit(1);
});
