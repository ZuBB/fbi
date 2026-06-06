import { ChatRepository, StatesRepository } from '../../../infra/db/index.js';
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
import { createSaveStateHandler } from './91-save-state.handler.js';
import {
  HandlersDispatcher,
  type HandlersDispatcherHooks,
} from './handlers-dispatcher.js';

type CreateHandlersDispatcherOptions = {
  hooks?: HandlersDispatcherHooks;
  repositories: {
    chatRepository: ChatRepository;
    statesRepository: StatesRepository;
  };
};

export function createHandlersDispatcher(options: CreateHandlersDispatcherOptions) {
  const { hooks, repositories } = options;
  const { chatRepository, statesRepository } = repositories;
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
    createSaveStateHandler({ statesRepository }),
  ];

  return new HandlersDispatcher({ handlers, hooks });
}
