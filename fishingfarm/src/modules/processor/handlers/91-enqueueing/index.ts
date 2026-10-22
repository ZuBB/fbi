import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';
import { createControlMessageSchedulerHandler } from './control-message-scheduler.case.js';
import { createPauseForFishingSadnessHandler } from './pause-for-fishing-sadness.case.js';

export function createEnqueueingCases(options: {
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  scheduler: MessageScheduler;
}): MessageHandler[] {
  return [
    createPauseForFishingSadnessHandler(options),
    createControlMessageSchedulerHandler(options),
  ];
}
