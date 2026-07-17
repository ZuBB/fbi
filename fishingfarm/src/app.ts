import {
  closeDatabase,
  createDatabase,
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
  ensureDirectory,
  runtimeConfig,
  type ServiceLifecycle,
} from './shared/index.js';

const logger = createLogger('APP');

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
    create: (db): { start(): Promise<void>; stop(): Promise<void>; } => createTokenManagerService({ db, logger: createLogger('AUTH') }),
  },
  {
    name: 'processor',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createProcessorService({ db, logger: createLogger('PROC'), scheduler }),
  },
  {
    name: 'decider',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createDeciderService({ db, logger: createLogger('DECIDER'), scheduler }),
  },
  {
    name: 'chatter',
    create: (db, scheduler): { start(): Promise<void>; stop(): Promise<void>; } => createChatterService({
      db,
      logger: createLogger('CHAT'),
      connectionLogger: runtimeConfig.logs.chatConnectionEnabled
        ? createLogger('CHAT-CONN')
        : createLogger('CHAT-CONN', { console: null, logDir: null }),
      messageLogger: runtimeConfig.logs.chatMessageEnabled
        ? createLogger('CHAT-MSG', {
          console: runtimeConfig.logs.chatMessageConsole ? console : null,
        })
        : createLogger('CHAT-MSG', { console: null, logDir: null }),
      scheduler,
    }),
  },
  {
    name: 'control websocket',
    create: (_db, scheduler): ServiceLifecycle =>
      createControlService({ logger: createLogger(runtimeConfig.main.name), scheduler }),
  },
];

const stopServices = async (services: RuntimeService[]): Promise<void> => {
  for (const { name, service } of [...services].toReversed()) {
    try {
      logger.info(`Stopping service: ${name}`);
      await service.stop();
      logger.info(`Stopped service: ${name}`);
    } catch (error) {
      logger.error(`Failed to stop service: ${name}`, error);
    }
  }
};

const prepareDatabase = async (): Promise<AppDatabase> => {
  logger.info('Using sqlite db', runtimeConfig.sqlite.relpath);
  await ensureDirectory(runtimeConfig.sqlite.dataDir);
  const db = createDatabase();
  if (runtimeConfig.sqlite.applyMigrations) {
    logger.info('Applying sqlite migrations');
    runDatabaseMigrations(db);
  } else {
    logger.info('Skipping sqlite migrations; run bun run db:migrate to apply manually');
  }
  return db;
};

const startService = async (
  factory: RuntimeServiceFactory,
  db: AppDatabase,
  scheduler: MessageScheduler,
): Promise<RuntimeService> => {
  logger.info(`Starting service: ${factory.name}`);
  const service = factory.create(db, scheduler);
  try {
    await service.start();
  } catch (error) {
    logger.error(`Service startup failed: ${factory.name}`, error);
    try {
      await service.stop();
    } catch (stopError) {
      logger.error('Failed to stop service after startup failure', {
        service: factory.name, error: stopError,
      });
    }
    throw error;
  }
  logger.info(`Started service: ${factory.name}`);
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
    logger.info(`Shutting down unified runtime: ${signal}`);
    try {
      await stopServices(options.services);
    } finally {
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
  const scheduler = new MessageScheduler(db, createLogger('SCHEDULER'));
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
    logger.error('Unified runtime startup failed', error);
    await shutdown('startup-failure', 1);
    return;
  }

  registerShutdownSignals(shutdown);
  logger.info('Unified fishingfarm runtime started');
}
