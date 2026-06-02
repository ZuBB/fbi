import type { Database } from 'bun:sqlite';
import type { Worker } from 'bullmq';

import {
  createChatPersistedQueue,
  createChatPersistedWorker,
  createChatValidateWorker,
} from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import { ChatRepository } from './chat-repository.js';
import { createPersistChatWorkerHandler } from './workers/persist-chat-worker.js';
import { createValidateChatWorkerHandler } from './workers/validate-chat-worker.js';

type ProcessorServiceOptions = {
  db: Database;
};

const logger = createLogger(runtimeConfig.processor.name);

const closeWorker = async (worker: Worker) => {
  await worker.close();
};

export function createProcessorService({ db }: ProcessorServiceOptions) {
  const chatRepository = new ChatRepository(db);
  const persistedQueue = createChatPersistedQueue();
  const validateWorker = createChatValidateWorker(
    createValidateChatWorkerHandler({
      logger,
      persistedQueue,
    }),
  );

  const persistedWorker = createChatPersistedWorker(
    createPersistChatWorkerHandler({
      chatRepository,
      logger,
    }),
  );

  return {
    async start() {
      logger.info('Processor service started', {
        validateQueue: runtimeConfig.queue.chatValidate,
        persistedQueue: runtimeConfig.queue.chatPersisted,
      });
    },
    async stop() {
      await Promise.all([
        closeWorker(validateWorker),
        closeWorker(persistedWorker),
        persistedQueue.close(),
      ]);
    },
  };
}
