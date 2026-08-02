import { getLogger, type Logger } from '@logtape/logtape';

import { createControlService } from '../modules/control/control-service.js';
import { createDeciderService } from '../modules/decider/decider-service.js';
import { createProcessorService } from '../modules/processor/processor-service.js';
import {
  createDeliveryOutcomeService,
  MessageScheduler,
} from '../modules/scheduler/index.js';
import {
  prepareRuntimeDatabase,
  registerRuntimeShutdown,
  startRuntimeService,
  type RuntimeService,
} from './lifecycle.js';

const FISHINGFARM_VALUE = 'fishingfarm';
const PROCESSOR_VALUE = 'processor';
const DECIDER_VALUE = 'decider';
const SCHEDULE_PLANNER_AND_DELIVERY_OUTCOMES_VALUE =
  'schedule planner and delivery outcomes';
const CONTROL_WEBSOCKET_VALUE = 'control websocket';
const BOT_VALUE = 'bot';

const logger = getLogger(['fishingfarm', 'system']);
const scopedLogger = (scope: string): Logger =>
  getLogger([FISHINGFARM_VALUE, scope]);

export async function bootstrapBotRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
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
