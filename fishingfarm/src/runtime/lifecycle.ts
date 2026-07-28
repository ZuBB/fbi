import { getLogger } from '@logtape/logtape';
import {
  closeDatabase,
  createDatabase,
  getPendingDatabaseMigrationNames,
  type AppDatabase,
} from '../infra/db/index.js';
import {
  ensureDirectory,
  runtimeConfig,
  shutdownLogging,
  type ServiceLifecycle,
} from '../shared/index.js';

const SIGINT_VALUE = 'SIGINT';
const SIGTERM_VALUE = 'SIGTERM';
const SIGHUP_VALUE = 'SIGHUP';
const SIGUSR2_VALUE = 'SIGUSR2';


const logger = getLogger(['fishingfarm', 'system']);

export type RuntimeService = { name: string; service: ServiceLifecycle };
export type RuntimeContext = { db: AppDatabase; services: RuntimeService[] };

export const prepareRuntimeDatabase = async (): Promise<AppDatabase> => {
  logger.info('Using sqlite db', {
    databasePath: runtimeConfig.sqlite.relpath,
    event: 'database.selected',
  });
  await ensureDirectory(runtimeConfig.sqlite.dataDir);
  const db = createDatabase();
  const pending = getPendingDatabaseMigrationNames(db);
  if (pending.length === 0) return db;
  closeDatabase(db);
  throw new Error(`SQLite migrations are pending: ${pending.join(', ')}. Run bun run db:migrate first.`);
};

export const startRuntimeService = async (
  runtimeService: RuntimeService,
): Promise<RuntimeService> => {
  const { name, service } = runtimeService;
  logger.info('Starting service', { service: name, event: 'service.starting' });
  try {
    await service.start();
    logger.info('Started service', { service: name, event: 'service.started' });
    return runtimeService;
  } catch (error) {
    try {
      await service.stop();
    } catch (cleanupError) {
      logger.error('Failed to clean up service', {
        service: name, event: 'service.cleanup_failed', error: cleanupError,
      });
    }
    throw error;
  }
};

const stopRuntimeServices = async (services: RuntimeService[]): Promise<void> => {
  for (const item of [...services].toReversed()) {
    try {
      await item.service.stop();
    } catch (error) {
      logger.error('Failed to stop service', {
        service: item.name, event: 'service.stop_failed', error,
      });
    }
  }
};

export const createShutdown = (options: {
  close(): void;
  exit(code?: number): unknown;
  services: RuntimeService[];
}): ((signal: string, exitCode?: number) => Promise<void>) => {
  let stopping = false;
  return async (_signal, exitCode = 0): Promise<void> => {
    if (stopping) return;
    stopping = true;
    await stopRuntimeServices(options.services);
    options.close();
    options.exit(exitCode);
  };
};

export const registerRuntimeShutdown = (
  runtimeName: string,
  context: RuntimeContext,
): void => {
  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;

    stopping = true;
    logger.info('Stopping runtime', { runtime: runtimeName, signal, event: 'runtime.stopping' });
    await stopRuntimeServices(context.services);
    await shutdownLogging();
    closeDatabase(context.db);
    process.exit(0);
  };

  for (const signal of [SIGINT_VALUE, SIGTERM_VALUE, SIGHUP_VALUE, SIGUSR2_VALUE] as const) {
    process.once(signal, (): void => { void shutdown(signal); });
  }
};
