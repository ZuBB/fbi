import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';
import { createControlMessageSchedulerHandler } from './control-message-scheduler.case.js';
import { createEnqueueFlippedBoatSailCommandHandler } from './enqueue-flipped-boat-sail-command.case.js';
import { createEnqueueFullBoatDumpCommandsHandler } from './enqueue-full-boat-dump-commands.case.js';
import { createEnqueueStateRefreshHandler } from './enqueue-state-refresh.case.js';
import { createPauseForFishingSadnessHandler } from './pause-for-fishing-sadness.case.js';

export function createEnqueueingCases(options: {
  logger?: Logger;
  scheduler: MessageScheduler;
}): MessageHandler[] {
  return [
    createPauseForFishingSadnessHandler(options),
    createEnqueueFullBoatDumpCommandsHandler(options),
    createEnqueueFlippedBoatSailCommandHandler(options),
    createControlMessageSchedulerHandler(options),
    createEnqueueStateRefreshHandler(options),
  ];
}
