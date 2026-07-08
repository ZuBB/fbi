import {
  ChatRepository,
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  StatesRepository,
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
import { extractMessageMeaningHandler } from './08-extract-message-meaning.handler.js';
import { createPersistMessageHandler } from './90-persist-message.handler.js';
import { createEnqueueOllamaQuestionHandler } from './91-enqueue-ollama-question.handler.js';
import { createCloseFishingPoliceQuestionHandler } from './91-close-fishing-police-question.handler.js';
import { createRetryFishingPoliceQuestionHandler } from './91-retry-fishing-police-question.handler.js';
import { createSaveInventoryGoodsHandler } from './91-save-inventory-goods.handler.js';
import { createSaveCommandResponseStateHandler } from './91-save-command-response-state.handler.js';
import { createSaveMarketGoodsHandler } from './91-save-market-goods.handler.js';
import { createSaveStateHandler } from './91-save-state.handler.js';
import {
  HandlersDispatcher,
  type HandlersDispatcherHooks,
} from './handlers-dispatcher.js';
import type { FishingPoliceQuestionJobData } from '../../../shared/protocol/fishing-police-challenge.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';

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
  repositories: {
    chatRepository: ChatRepository;
    fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
    goodsRepository: GoodsRepository;
    statesRepository: StatesRepository;
  };
};

export function createHandlersDispatcher(options: CreateHandlersDispatcherOptions) {
  const { hooks, logger, ollamaQuestionQueue, repositories } = options;
  const {
    chatRepository,
    fishingPoliceQuestionsRepository,
    goodsRepository,
    statesRepository,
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
    extractMessageMeaningHandler,
    createPersistMessageHandler({ chatRepository }),
    createCloseFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository,
      logger,
    }),
    createRetryFishingPoliceQuestionHandler({
      fishingPoliceQuestionsRepository,
      logger,
      ollamaQuestionQueue,
    }),
    createEnqueueOllamaQuestionHandler({ logger, ollamaQuestionQueue }),
    createSaveMarketGoodsHandler({ goodsRepository, logger }),
    createSaveInventoryGoodsHandler({ goodsRepository, logger }),
    createSaveCommandResponseStateHandler({ statesRepository }),
    createSaveStateHandler({ statesRepository }),
  ];

  return new HandlersDispatcher({ handlers, hooks });
}
