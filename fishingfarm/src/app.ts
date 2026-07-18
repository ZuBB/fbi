import {
  closeDatabase,
  createDatabase,
  getPendingDatabaseMigrationNames,
  runDatabaseMigrations,
  type AppDatabase,
} from './infra/db/index.js';
import { createChatterService } from './modules/chatter/chatter-service.js';
import { createControlService } from './modules/control/control-service.js';
import { createDeciderService } from './modules/decider/decider-service.js';
import { createProcessorService } from './modules/processor/processor-service.js';
import { createTokenManagerService } from './modules/token-manager/token-manager-service.js';
import { MessageScheduler } from './modules/scheduler/index.js';
import {
  ensureDirectory,
  runtimeConfig,
  shutdownLogging,
  type ServiceLifecycle,
} from './shared/index.js';
import { getLogger, type Logger } from '@logtape/logtape';

const logger = getLogger(['fishingfarm', 'system']);
const scopedLogger = (scope: string): Logger => getLogger(['fishingfarm', scope]);

type RuntimeService = {
  name: string;
  service: ServiceLifecycle;
};

type RuntimeServiceFactory = {
  name: string;
  create(db: AppDatabase, scheduler: MessageScheduler): ServiceLifecycle;
};

const createServiceFactories = (): RuntimeServiceFactory[] => [
  {
    name: 'token manager',
    create: (db): { start(): Promise<void>; stop(): Promise<void>; } => createTokenManagerService({ db, logger: scopedLogger('auth') }),
  },
  {
    name: 'processor',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createProcessorService({ db, logger: scopedLogger('processor'), scheduler }),
  },
  {
    name: 'decider',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createDeciderService({ db, logger: scopedLogger('decider'), scheduler }),
  },
  {
    name: 'chatter',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createChatterService({
      db,
      logger,
      connectionLogger: scopedLogger('network'),
      auditLogger: scopedLogger('chat-audit'),
      scheduler,
    }),
  },
  {
    name: 'control websocket',
    create: (_db, scheduler): ServiceLifecycle =>
      createControlService({ logger, scheduler }),
  },
];

const stopServices = async (services: RuntimeService[]): Promise<void> => {
  for (const { name, service } of [...services].toReversed()) {
    try {
      logger.info('Stopping service', { service: name, event: 'service.stopping' });
      await service.stop();
      logger.info('Stopped service', { service: name, event: 'service.stopped' });
    } catch (error) {
      logger.error('Failed to stop service', { service: name, event: 'service.stop_failed', error });
    }
  }
};

const prepareDatabase = async (): Promise<AppDatabase> => {
  logger.info('Using sqlite db', { databasePath: runtimeConfig.sqlite.relpath, event: 'database.selected' });
  await ensureDirectory(runtimeConfig.sqlite.dataDir);
  const db = createDatabase();
  try {
    if (runtimeConfig.sqlite.applyMigrations) {
      logger.info('Applying sqlite migrations', { event: 'database.migrations.applying' });
      runDatabaseMigrations(db);
    } else {
      const pendingMigrations = getPendingDatabaseMigrationNames(db);
      if (pendingMigrations.length > 0) {
        logger.warn('SQLite migrations are pending; run bun run db:migrate to apply them', {
          event: 'database.migrations.pending',
          migrationCount: pendingMigrations.length,
          migrations: pendingMigrations,
        });
      }
    }
    return db;
  } catch (error) {
    logger.fatal('Database preparation failed', { event: 'database.prepare_failed', error });
    await shutdownLogging();
    closeDatabase(db);
    throw error;
  }
};

const startService = async (
  factory: RuntimeServiceFactory,
  db: AppDatabase,
  scheduler: MessageScheduler,
): Promise<RuntimeService> => {
  logger.info('Starting service', { service: factory.name, event: 'service.starting' });
  const service = factory.create(db, scheduler);
  try {
    await service.start();
  } catch (error) {
    logger.error('Service startup failed', { service: factory.name, event: 'service.start_failed', error });
    try {
      await service.stop();
    } catch (stopError) {
      logger.error('Failed to stop service after startup failure', { service: factory.name, event: 'service.cleanup_failed', error: stopError });
    }
    throw error;
  }
  logger.info('Started service', { service: factory.name, event: 'service.started' });
  return { name: factory.name, service };
};

export const createShutdown = (options: {
  close(): void;
  exit(code?: number): unknown;
  services: RuntimeService[];
}): ((signal: string, exitCode?: number) => Promise<void>) => {
  let shuttingDown = false;
  return async (signal, exitCode = 0): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down unified runtime', { signal, event: 'runtime.stopping' });
    try {
      await stopServices(options.services);
    } finally {
      await shutdownLogging();
      options.close();
      options.exit(exitCode);
    }
  };
};

const registerShutdownSignals = (
  shutdown: (signal: string) => Promise<void>,
): void => {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGUSR2'] as const) {
    process.once(signal, (): void => { void shutdown(signal); });
  }
};

export async function bootstrapUnifiedRuntime(): Promise<void> {
  const db = await prepareDatabase();
  const startedServices: RuntimeService[] = [];
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const shutdown = createShutdown({
    close: (): void => closeDatabase(db),
    exit: (code): never => process.exit(code),
    services: startedServices,
  });

  try {
    for (const factory of createServiceFactories()) {
      startedServices.push(await startService(factory, db, scheduler));
    }
  } catch (error) {
    logger.error('Unified runtime startup failed', { event: 'runtime.start_failed', error });
    await shutdown('startup-failure', 1);
    return;
  }

  registerShutdownSignals(shutdown);
  logger.info('Unified fishingfarm runtime started', { event: 'runtime.started' });
}
