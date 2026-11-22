import type { Logger } from '@logtape/logtape';

import { PlayersRepository, type AppDatabase } from '../infra/db/index.js';
import { syncCatalogGoods } from '../infra/db/sync-catalog-goods.js';
import { waitForChatterIncomingDrain } from '../infra/queue/chat-queues.js';
import { createControlService } from '../modules/control/control-service.js';
import {
  createOverlayLink,
  type OverlayLink,
} from '../modules/control/overlay-link.js';
import { DispatcherService } from '../modules/dispatcher/dispatcher-service.js';
import { createFishingPoliceService } from '../modules/fishing-police/fishing-police-service.js';
import { createMuteProbeResolverService } from '../modules/mute-probes/mute-probe-resolver.js';
import { createBuffProjectionService } from '../modules/processor/buff-projection-rebuild.js';
import { createObservationRetentionService } from '../modules/processor/observation-retention.js';
import { createProcessorService } from '../modules/processor/processor-service.js';
import {
  createDeliveryOutcomeService,
  MessageScheduler,
} from '../modules/scheduler/index.js';
import { createOutboxRetentionService } from '../modules/scheduler/outbox-retention.js';
import { createSeaBossScreenshotService } from '../modules/sea-bosses/sea-boss-screenshots.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import { CATALOG_GOODS } from '../shared/protocol/goods-catalog.js';
import { getAppLogger, getSystemLogger } from '../shared/services/logger.js';
import type { ServiceLifecycle } from '../shared/types/service-lifecycle.js';
import {
  prepareRuntimeDatabase,
  registerRuntimeShutdown,
  startRuntimeService,
  type RuntimeService,
} from './lifecycle.js';

type ServiceDefinition = { name: string; create: () => ServiceLifecycle };

const PROCESSOR_VALUE = 'processor';
const FISHING_POLICE_VALUE = 'fishing-police';
const BUFF_PROJECTION_VALUE = 'buff projection';
const DISPATCHER_VALUE = 'dispatcher';
const SCHEDULER_VALUE = 'scheduler';
const OBSERVATION_RETENTION_VALUE = 'observation retention';
const OUTBOX_RETENTION_VALUE = 'outbox retention';
const DELIVERY_OUTCOMES_VALUE = 'delivery outcomes';
const MUTE_PROBES_VALUE = 'mute probes';
const SEA_BOSS_SCREENSHOTS_VALUE = 'sea boss screenshots';
const CONTROL_WEBSOCKET_VALUE = 'control websocket';
const BOT_VALUE = 'bot';
// How long the dispatcher waits for queued chat before its first decision.
const BACKLOG_DRAIN_TIMEOUT_MS = 30_000;

const logger = getSystemLogger();
const scopedLogger = (scope: string): Logger => getAppLogger(scope);

const createDispatcher = (
  db: AppDatabase,
  scheduler: MessageScheduler,
): DispatcherService => {
  const dispatcherLogger = scopedLogger(DISPATCHER_VALUE);

  return new DispatcherService({
    channel: runtimeConfig.chatter.channelUsername,
    db,
    defaultReplyTimeoutMs: runtimeConfig.automation.replyTimeoutMs,
    dryRun: runtimeConfig.automation.dispatcherDryRun,
    logger: dispatcherLogger,
    // Main first: control requests without a player go to the first one.
    players: new PlayersRepository(db)
      .listEnabled()
      .toSorted((a, b): number => Number(b.isMain) - Number(a.isMain)),
    scheduler,
    skipCommandIds: runtimeConfig.commands.skipCommandSendingCommandIds,
    waitForBacklog: async (): Promise<void> => {
      const drained = await waitForChatterIncomingDrain(
        BACKLOG_DRAIN_TIMEOUT_MS,
      );

      if (!drained) {
        dispatcherLogger.warn('Started before the incoming backlog drained');
      }
    },
  });
};

// Off when its delay is 0.
const seaBossScreenshotDefinitions = (
  db: AppDatabase,
  overlay: OverlayLink,
): ServiceDefinition[] => {
  const { delaySeconds, directory } = runtimeConfig.seaBossScreenshots;

  if (delaySeconds === 0) {
    logger.info('Sea boss frames off: SEA_BOSS_SCREENSHOT_DELAY_SECONDS is 0');
    return [];
  }

  return [
    {
      name: SEA_BOSS_SCREENSHOTS_VALUE,
      create: (): ServiceLifecycle =>
        createSeaBossScreenshotService({
          db,
          delaySeconds,
          directory,
          logger: scopedLogger(SEA_BOSS_SCREENSHOTS_VALUE),
          overlay,
        }),
    },
  ];
};

// Created and started in order, as each may depend on the ones before it.
const createServiceDefinitions = (
  db: AppDatabase,
  scheduler: MessageScheduler,
  dispatcher: DispatcherService,
  overlay: OverlayLink,
): ServiceDefinition[] => [
  {
    name: PROCESSOR_VALUE,
    create: (): ServiceLifecycle =>
      createProcessorService({
        db,
        logger: scopedLogger(PROCESSOR_VALUE),
        onProcessed: dispatcher.wake,
        scheduler,
      }),
  },
  {
    name: FISHING_POLICE_VALUE,
    create: (): ServiceLifecycle =>
      createFishingPoliceService({
        db,
        logger: scopedLogger(FISHING_POLICE_VALUE),
        scheduler,
      }),
  },
  {
    name: BUFF_PROJECTION_VALUE,
    create: (): ServiceLifecycle =>
      createBuffProjectionService({
        db,
        logger: scopedLogger(PROCESSOR_VALUE),
      }),
  },
  {
    name: DELIVERY_OUTCOMES_VALUE,
    create: (): ServiceLifecycle => createDeliveryOutcomeService(scheduler, db),
  },
  {
    name: MUTE_PROBES_VALUE,
    create: (): ServiceLifecycle =>
      createMuteProbeResolverService({
        db,
        logger: scopedLogger(MUTE_PROBES_VALUE),
      }),
  },
  {
    name: OBSERVATION_RETENTION_VALUE,
    create: (): ServiceLifecycle =>
      createObservationRetentionService({
        db,
        logger: scopedLogger(PROCESSOR_VALUE),
      }),
  },
  {
    name: OUTBOX_RETENTION_VALUE,
    create: (): ServiceLifecycle =>
      createOutboxRetentionService({
        db,
        logger: scopedLogger(SCHEDULER_VALUE),
      }),
  },
  { name: DISPATCHER_VALUE, create: (): ServiceLifecycle => dispatcher },
  ...seaBossScreenshotDefinitions(db, overlay),
  {
    name: CONTROL_WEBSOCKET_VALUE,
    create: (): ServiceLifecycle =>
      createControlService({
        drills: dispatcher.control,
        logger,
        overlay,
        scheduler,
      }),
  },
];

export async function bootstrapBotRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();

  // The migration syncs the catalog too, but a change to the catalog alone
  // brings no migration, so a running database would never learn of it.
  syncCatalogGoods(db);
  logger.info(`Synced ${CATALOG_GOODS.length} goods into the goods catalog`);

  const scheduler = new MessageScheduler(db, scopedLogger(SCHEDULER_VALUE));

  if (new PlayersRepository(db).listEnabled().length === 0) {
    logger.error(
      'No enabled players; add one with bun run players:add @login --main',
    );
  }

  const dispatcher = createDispatcher(db, scheduler);
  const services: RuntimeService[] = [];
  const definitions = createServiceDefinitions(
    db,
    scheduler,
    dispatcher,
    createOverlayLink(),
  );
  for (const { name, create } of definitions) {
    services.push(await startRuntimeService({ name, service: create() }));
  }
  registerRuntimeShutdown(BOT_VALUE, { db, services });
  logger.info('Bot runtime started');
}
