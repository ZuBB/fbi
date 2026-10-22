import type { FishingPoliceQuestionsRepository } from '../../../../infra/db/index.js';
import type { FishingPoliceQuestionJobData } from '../../../../shared/protocol/fishing-police-challenge.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';
import { createCloseFishingPoliceQuestionHandler } from './close-question.case.js';
import { createEnqueueOllamaQuestionHandler } from './enqueue-question.case.js';
import { createRetryFishingPoliceQuestionHandler } from './retry-question.case.js';

export type OllamaQuestionQueue = {
  add(
    name: string,
    data: FishingPoliceQuestionJobData,
    options: { delay?: number; jobId: string },
  ): Promise<unknown>;
};

export function createFishingPoliceCases(options: {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  ollamaQuestionQueue: OllamaQuestionQueue;
  scheduler: MessageScheduler;
}): MessageHandler[] {
  return [
    createCloseFishingPoliceQuestionHandler(options),
    createRetryFishingPoliceQuestionHandler(options),
    createEnqueueOllamaQuestionHandler(options),
  ];
}
