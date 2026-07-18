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
  createLogger,
  createChatAuditLogger,
  ensureDirectory,
  flushLoggers,
  runtimeConfig,
  type ServiceLifecycle,
} from './shared/index.js';

const logger = createLogger('system');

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
    create: (db): { start(): Promise<void>; stop(): Promise<void>; } => createTokenManagerService({ db, logger: createLogger('auth') }),
  },
  {
    name: 'processor',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createProcessorService({ db, logger: createLogger('processor'), scheduler }),
  },
  {
    name: 'decider',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createDeciderService({ db, logger: createLogger('decider'), scheduler }),
  },
  {
    name: 'chatter',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createChatterService({
      db,
      logger,
      connectionLogger: createLogger('network'),
      auditLogger: createChatAuditLogger(),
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
      logger.info({ service: name, event: 'service.stopping' }, 'Stopping service');
      await service.stop();
      logger.info({ service: name, event: 'service.stopped' }, 'Stopped service');
    } catch (error) {
      logger.error({ service: name, event: 'service.stop_failed', error }, 'Failed to stop service');
    }
  }
};

const prepareDatabase = async (): Promise<AppDatabase> => {
  logger.info({ databasePath: runtimeConfig.sqlite.relpath, event: 'database.selected' }, 'Using sqlite db');
  await ensureDirectory(runtimeConfig.sqlite.dataDir);
  const db = createDatabase();
  try {
    if (runtimeConfig.sqlite.applyMigrations) {
      logger.info({ event: 'database.migrations.applying' }, 'Applying sqlite migrations');
      runDatabaseMigrations(db);
    } else {
      const pendingMigrations = getPendingDatabaseMigrationNames(db);
      if (pendingMigrations.length > 0) {
        logger.warn({
          event: 'database.migrations.pending',
          migrationCount: pendingMigrations.length,
          migrations: pendingMigrations,
        }, 'SQLite migrations are pending; run bun run db:migrate to apply them');
      }
    }
    return db;
  } catch (error) {
    logger.fatal({ event: 'database.prepare_failed', error }, 'Database preparation failed');
    await flushLoggers();
    closeDatabase(db);
    throw error;
  }
};

const startService = async (
  factory: RuntimeServiceFactory,
  db: AppDatabase,
  scheduler: MessageScheduler,
): Promise<RuntimeService> => {
  logger.info({ service: factory.name, event: 'service.starting' }, 'Starting service');
  const service = factory.create(db, scheduler);
  try {
    await service.start();
  } catch (error) {
    logger.error({ service: factory.name, event: 'service.start_failed', error }, 'Service startup failed');
    try {
      await service.stop();
    } catch (stopError) {
      logger.error({ service: factory.name, event: 'service.cleanup_failed', error: stopError },
        'Failed to stop service after startup failure');
    }
    throw error;
  }
  logger.info({ service: factory.name, event: 'service.started' }, 'Started service');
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
    logger.info({ signal, event: 'runtime.stopping' }, 'Shutting down unified runtime');
    try {
      await stopServices(options.services);
    } finally {
      await flushLoggers();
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
  const scheduler = new MessageScheduler(db, createLogger('scheduler'));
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
    logger.error({ event: 'runtime.start_failed', error }, 'Unified runtime startup failed');
    await shutdown('startup-failure', 1);
    return;
  }

  registerShutdownSignals(shutdown);
  logger.info({ event: 'runtime.started' }, 'Unified fishingfarm runtime started');
}
