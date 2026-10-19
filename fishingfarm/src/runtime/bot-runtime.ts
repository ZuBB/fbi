import type { Logger } from '@logtape/logtape';

import { PlayersRepository, type AppDatabase } from '../infra/db/index.js';
import { waitForChatterIncomingDrain } from '../infra/queue/chat-queues.js';
import { createControlService } from '../modules/control/control-service.js';
import { createCommandResponseScheduleMemory } from '../modules/decider/command-response-schedules.js';
import { createDeciderService } from '../modules/decider/decider-service.js';
import { DispatcherService } from '../modules/dispatcher/dispatcher-service.js';
import { createObservationRetentionService } from '../modules/processor/observation-retention.js';
import { createProcessorService } from '../modules/processor/processor-service.js';
import {
  createDeliveryOutcomeService,
  MessageScheduler,
} from '../modules/scheduler/index.js';
import { AutomationMode, runtimeConfig } from '../shared/config/runtime.js';
import { getAppLogger, getSystemLogger } from '../shared/services/logger.js';
import {
  prepareRuntimeDatabase,
  registerRuntimeShutdown,
  startRuntimeService,
  type RuntimeService,
} from './lifecycle.js';
import { runCriticalStartupRoutines } from './startup-routines.js';

const PROCESSOR_VALUE = 'processor';
const DECIDER_VALUE = 'decider';
const DISPATCHER_VALUE = 'dispatcher';
const OBSERVATION_RETENTION_VALUE = 'observation retention';
const SCHEDULE_PLANNER_AND_DELIVERY_OUTCOMES_VALUE =
  'schedule planner and delivery outcomes';
const CONTROL_WEBSOCKET_VALUE = 'control websocket';
const STARTUP_VALUE = 'startup';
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
    players: new PlayersRepository(db).list(),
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

export async function bootstrapBotRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const dispatcherMode =
    runtimeConfig.automation.mode === AutomationMode.Dispatcher;
  const commandResponseScheduleMemory = createCommandResponseScheduleMemory();

  // Players must exist before the processor resolves addressees to them.
  new PlayersRepository(db).ensure({
    id: runtimeConfig.chatter.senderUserId,
    login: runtimeConfig.chatter.senderUsername,
  });

  if (!dispatcherMode) {
    await runCriticalStartupRoutines({
      commandResponseScheduleMemory,
      db,
      logger: scopedLogger(STARTUP_VALUE),
      scheduler,
    });
  }

  const dispatcher = dispatcherMode ? createDispatcher(db, scheduler) : null;
  const services: RuntimeService[] = [];
  services.push(
    await startRuntimeService({
      name: PROCESSOR_VALUE,
      service: createProcessorService({
        db,
        legacyReactions: !dispatcherMode,
        logger: scopedLogger(PROCESSOR_VALUE),
        onProcessed: dispatcher?.wake,
        scheduler,
      }),
    }),
  );
  services.push(
    await startRuntimeService({
      name: DECIDER_VALUE,
      service: createDeciderService({
        automation: !dispatcherMode,
        commandResponseScheduleMemory,
        db,
        logger: scopedLogger(DECIDER_VALUE),
        scheduler,
      }),
    }),
  );
  services.push(
    await startRuntimeService({
      name: SCHEDULE_PLANNER_AND_DELIVERY_OUTCOMES_VALUE,
      service: createDeliveryOutcomeService(scheduler, db),
    }),
  );
  services.push(
    await startRuntimeService({
      name: OBSERVATION_RETENTION_VALUE,
      service: createObservationRetentionService({
        db,
        logger: scopedLogger(PROCESSOR_VALUE),
      }),
    }),
  );

  if (dispatcher) {
    services.push(
      await startRuntimeService({
        name: DISPATCHER_VALUE,
        service: dispatcher,
      }),
    );
  }

  services.push(
    await startRuntimeService({
      name: CONTROL_WEBSOCKET_VALUE,
      service: createControlService({
        drills: dispatcher?.control,
        logger,
        scheduler,
      }),
    }),
  );
  registerRuntimeShutdown(BOT_VALUE, { db, services });
  logger.info('Bot runtime started', {
    automation: runtimeConfig.automation.mode,
  });
}
