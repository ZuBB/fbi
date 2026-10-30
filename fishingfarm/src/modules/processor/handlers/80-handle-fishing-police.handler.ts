import type { FishingPoliceQuestionsRepository } from '../../../infra/db/index.js';
import type { Logger } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import {
  createFishingPoliceCases,
  type OllamaQuestionQueue,
} from './80-fishing-police/index.js';
import type { MessageHandler } from './_handler.interface.js';
import type { PlayerLookup } from './_own-players.js';

const FISHING_POLICE_VALUE = 'fishing-police';

export function createFishingPoliceHandler(options: {
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  findOwnPlayer: PlayerLookup;
  logger?: Logger;
  ollamaQuestionQueue: OllamaQuestionQueue;
  scheduler: MessageScheduler;
}): MessageHandler {
  const cases = createFishingPoliceCases(options);

  return {
    name: FISHING_POLICE_VALUE,
    async handle(data) {
      for (const handler of cases) {
        await handler.handle(data);
      }

      return data;
    },
  };
}
