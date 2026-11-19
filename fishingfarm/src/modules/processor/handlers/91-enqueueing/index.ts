import {
  BadCatchesRepository,
  MuteProbesRepository,
  type AppDatabase,
} from '../../../../infra/db/index.js';
import { runtimeConfig } from '../../../../shared/config/runtime.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';
import { createControlMessageSchedulerHandler } from './control-message-scheduler.case.js';
import { createPauseForFishingSadnessHandler } from './pause-for-fishing-sadness.case.js';
import { createProbeMuteCase } from './probe-mute.case.js';

export function createEnqueueingCases(options: {
  db: AppDatabase;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  // Defaults to MUTE_PROBES_ENABLED.
  muteProbesEnabled?: boolean;
  scheduler: MessageScheduler;
}): MessageHandler[] {
  const { db, findOwnPlayer, logger, scheduler } = options;
  return [
    createPauseForFishingSadnessHandler(options),
    createProbeMuteCase({
      badCatches: new BadCatchesRepository(db),
      enabled: options.muteProbesEnabled ?? runtimeConfig.automation.muteProbes,
      findOwnPlayer,
      logger,
      muteProbes: new MuteProbesRepository(db),
      scheduler,
    }),
    createControlMessageSchedulerHandler(options),
  ];
}
