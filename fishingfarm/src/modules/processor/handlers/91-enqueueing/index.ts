import type { LoggerInstance } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';
import { createControlMessageSchedulerHandler } from './control-message-scheduler.case.js';
import { createEnqueueFlippedBoatSailCommandHandler } from './enqueue-flipped-boat-sail-command.case.js';
import { createEnqueueFullBoatDumpCommandsHandler } from './enqueue-full-boat-dump-commands.case.js';
import { createEnqueueStateRefreshHandler } from './enqueue-state-refresh.case.js';

export function createEnqueueingCases(options: {
  logger?: LoggerInstance;
  scheduler: MessageScheduler;
}): MessageHandler[] {
  return [
    createEnqueueFullBoatDumpCommandsHandler(options),
    createEnqueueFlippedBoatSailCommandHandler(options),
    createControlMessageSchedulerHandler(options),
    createEnqueueStateRefreshHandler(options),
  ];
}
