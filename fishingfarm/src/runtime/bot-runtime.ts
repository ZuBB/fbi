import type { Logger } from '@logtape/logtape';

import { createControlService } from '../modules/control/control-service.js';
import { createCommandResponseScheduleMemory } from '../modules/decider/command-response-schedules.js';
import { createDeciderService } from '../modules/decider/decider-service.js';
import { createProcessorService } from '../modules/processor/processor-service.js';
import {
  createDeliveryOutcomeService,
  MessageScheduler,
} from '../modules/scheduler/index.js';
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
const SCHEDULE_PLANNER_AND_DELIVERY_OUTCOMES_VALUE =
  'schedule planner and delivery outcomes';
const CONTROL_WEBSOCKET_VALUE = 'control websocket';
const STARTUP_VALUE = 'startup';
const BOT_VALUE = 'bot';

const logger = getSystemLogger();
const scopedLogger = (scope: string): Logger => getAppLogger(scope);

export async function bootstrapBotRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const commandResponseScheduleMemory = createCommandResponseScheduleMemory();
  await runCriticalStartupRoutines({
    commandResponseScheduleMemory,
    db,
    logger: scopedLogger(STARTUP_VALUE),
    scheduler,
  });
  const services: RuntimeService[] = [];
  services.push(
    await startRuntimeService({
      name: PROCESSOR_VALUE,
      service: createProcessorService({
        db,
        logger: scopedLogger(PROCESSOR_VALUE),
        scheduler,
      }),
    }),
  );
  services.push(
    await startRuntimeService({
      name: DECIDER_VALUE,
      service: createDeciderService({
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
      name: CONTROL_WEBSOCKET_VALUE,
      service: createControlService({ logger, scheduler }),
    }),
  );
  registerRuntimeShutdown(BOT_VALUE, { db, services });
  logger.info('Bot runtime started');
}
