import type { Database } from 'bun:sqlite';
import type { Worker } from 'bullmq';

import {
  createChatDecipherMessageTypeQueue,
  createChatDecipherMessageTypeWorker,
  createChatPersistedQueue,
  createChatPersistedWorker,
  createChatValidateAuthorQueue,
  createChatValidateAuthorWorker,
  createChatValidateAddresseeQueue,
  createChatValidateAddresseeWorker,
  createChatValidateWorker,
} from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import { ChatRepository } from '../../shared/chat/chat-repository.js';
import { createFilterOutMessageWorkerHandler } from './workers/00-filter-out-message.js';
import { createDecipherMessageTypeWorkerHandler } from './workers/02-decipher-bots-message-type.js';
import { createValidateMessageAuthorWorkerHandler } from './workers/01-validate-message-author.js';
import { createValidateMessageAddresseeWorkerHandler } from './workers/03-validate-message-addressee.js';
import { createPersistMessageWorkerHandler } from './workers/99-persist-message.js';

type ProcessorServiceOptions = {
  db: Database;
};

const logger = createLogger(runtimeConfig.processor.name);

const closeWorker = async (worker: Worker) => {
  await worker.close();
};

export function createProcessorService({ db }: ProcessorServiceOptions) {
  const chatRepository = new ChatRepository(db);
  const validateAuthorQueue = createChatValidateAuthorQueue();
  const decipherMessageTypeQueue = createChatDecipherMessageTypeQueue();
  const validateAddresseeQueue = createChatValidateAddresseeQueue();
  const persistedQueue = createChatPersistedQueue();
  const filterOutWorker = createChatValidateWorker(
    createFilterOutMessageWorkerHandler({
      logger,
      validateAuthorQueue,
    }),
  );
  const validateAuthorWorker = createChatValidateAuthorWorker(
    createValidateMessageAuthorWorkerHandler({
      logger,
      decipherMessageTypeQueue,
    }),
  );
  const decipherMessageTypeWorker = createChatDecipherMessageTypeWorker(
    createDecipherMessageTypeWorkerHandler({
      logger,
      validateAddresseeQueue,
    }),
  );
  const validateAddresseeWorker = createChatValidateAddresseeWorker(
    createValidateMessageAddresseeWorkerHandler({
      logger,
      persistedQueue,
    }),
  );

  const persistedWorker = createChatPersistedWorker(
    createPersistMessageWorkerHandler({
      chatRepository,
      logger,
    }),
  );

  return {
    async start() {
      logger.info('Processor service started', {
        filterOutQueue: runtimeConfig.queue.chatValidate,
        validateAuthorQueue: runtimeConfig.queue.chatValidateAuthor,
        decipherMessageTypeQueue: runtimeConfig.queue.chatDecipherMessageType,
        validateAddresseeQueue: runtimeConfig.queue.chatValidateAddressee,
        persistedQueue: runtimeConfig.queue.chatPersisted,
      });
    },
    async stop() {
      await Promise.all([
        closeWorker(filterOutWorker),
        closeWorker(validateAuthorWorker),
        closeWorker(decipherMessageTypeWorker),
        closeWorker(validateAddresseeWorker),
        closeWorker(persistedWorker),
        validateAuthorQueue.close(),
        decipherMessageTypeQueue.close(),
        validateAddresseeQueue.close(),
        persistedQueue.close(),
      ]);
    },
  };
}
