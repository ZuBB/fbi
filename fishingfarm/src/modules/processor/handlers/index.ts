import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';
import type { MessageHandler } from './_handler.interface.js';
import { filterOutMessageHandler } from './00-filter-out-message.handler.js';
import { extractMessageTypeSourceStringHandler } from './01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from './02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from './03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from './04-detect-bot-message-type.handler.js';
import { validateMessageAuthorHandler } from './05-validate-message-author.handler.js';
import { validateMessageAddresseeHandler } from './06-validate-message-addressee.handler.js';
import { validateMessageTypeHandler } from './07-validate-message-type.handler.js';
import { createExtractMessageMeaningHandler } from './08-extract-message-meaning.handler.js';
import { createPersistMessageHandler } from './90-persist-message.handler.js';
import { createFishingPoliceHandler } from './80-handle-fishing-police.handler.js';
import { createEnqueueingHandler } from './91-enqueue-message-effects.handler.js';
import {
  HandlersDispatcher,
  type HandlersDispatcherHooks,
} from './handlers-dispatcher.js';
import type { FishingPoliceQuestionJobData } from '../../../shared/protocol/fishing-police-challenge.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';

type CreateHandlersDispatcherOptions = {
  hooks?: HandlersDispatcherHooks;
  logger?: LoggerInstance;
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

export function createHandlersDispatcher(options: CreateHandlersDispatcherOptions): HandlersDispatcher {
  const { db, hooks, logger, ollamaQuestionQueue, scheduler, repositories } = options;
  const {
    fishingPoliceQuestionsRepository,
    goodsRepository,
  } = repositories;
  const handlers: MessageHandler[] = [
    filterOutMessageHandler,
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
    validateMessageAuthorHandler,
    validateMessageAddresseeHandler,
    validateMessageTypeHandler,
    createExtractMessageMeaningHandler({ goodsRepository, logger }),
    createFishingPoliceHandler({
      fishingPoliceQuestionsRepository,
      logger,
      ollamaQuestionQueue,
    }),
    createPersistMessageHandler({ db, logger }),
    createEnqueueingHandler({ logger, scheduler }),
  ];

  return new HandlersDispatcher({ handlers, hooks });
}
