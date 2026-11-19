import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';
import type { FishingPoliceQuestionJobData } from '../../../shared/protocol/fishing-police-challenge.js';
import type { Logger } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { filterOutMessageHandler } from './00-filter-out-message.handler.js';
import { createRecordOwnMessageHandler } from './00-record-own-message.handler.js';
import { extractMessageTypeSourceStringHandler } from './01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from './02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from './03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from './04-detect-bot-message-type.handler.js';
import { validateMessageAuthorHandler } from './05-validate-message-author.handler.js';
import { createExtractMessageMeaningHandler } from './08-extract-message-meaning.handler.js';
import { createFishingPoliceHandler } from './80-handle-fishing-police.handler.js';
import { createPersistMessageHandler } from './90-persist-message.handler.js';
import { createEnqueueingHandler } from './91-enqueue-message-effects.handler.js';
import type { MessageHandler } from './_handler.interface.js';
import { createOwnPlayerLookup } from './_own-players.js';
import { HandlersDispatcher } from './handlers-dispatcher.js';

type CreateHandlersDispatcherOptions = {
  logger?: Logger;
  now?: () => Date;
  ollamaQuestionQueue: {
    add(
      name: string,
      data: FishingPoliceQuestionJobData,
      options: { jobId: string },
    ): Promise<unknown>;
  };
  scheduler: MessageScheduler;
  db: AppDatabase;
  repositories: {
    fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
    goodsRepository: GoodsRepository;
  };
};

export function createHandlersDispatcher(
  options: CreateHandlersDispatcherOptions,
): HandlersDispatcher {
  const { db, logger, now, ollamaQuestionQueue, scheduler, repositories } =
    options;
  const { fishingPoliceQuestionsRepository, goodsRepository } = repositories;
  const findOwnPlayer = createOwnPlayerLookup(db);
  const handlers: MessageHandler[] = [
    createRecordOwnMessageHandler({ db, now }),
    filterOutMessageHandler,
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
    validateMessageAuthorHandler,
    createExtractMessageMeaningHandler({ goodsRepository, logger }),
    createFishingPoliceHandler({
      fishingPoliceQuestionsRepository,
      findOwnPlayer,
      logger,
      ollamaQuestionQueue,
      scheduler,
    }),
    createPersistMessageHandler({ db, logger, now }),
    createEnqueueingHandler({ db, findOwnPlayer, logger, scheduler }),
  ];

  return new HandlersDispatcher({ handlers });
}
