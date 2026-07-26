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

const logger = getLogger(['fishingfarm', 'system']);
const scopedLogger = (scope: string): Logger => getLogger(['fishingfarm', scope]);

export async function bootstrapBotRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const services: RuntimeService[] = [];
  services.push(await startRuntimeService({
    name: 'processor',
    service: createProcessorService({ db, logger: scopedLogger('processor'), scheduler }),
  }));
  services.push(await startRuntimeService({
    name: 'decider',
    service: createDeciderService({ db, logger: scopedLogger('decider'), scheduler }),
  }));
  services.push(await startRuntimeService({
    name: 'schedule planner and delivery outcomes',
    service: createDeliveryOutcomeService(scheduler, db),
  }));
  services.push(await startRuntimeService({
    name: 'control websocket',
    service: createControlService({ logger, scheduler }),
  }));
  registerRuntimeShutdown('bot', { db, services });
  logger.info('Bot runtime started', { event: 'runtime.bot_started' });
}
