import type { Database } from 'bun:sqlite';
import type { Worker } from 'bullmq';

import {
  createChatDecipherMessageTypeQueue,
  createChatDecipherMessageTypeWorker,
  createChatPersistMessageQueue,
  createChatPersistMessageWorker,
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
import { createValidateMessageTypeWorkerHandler } from './workers/04-validate-message-type.js';
import { createPersistMessageWorkerHandler } from './workers/99-persist-message.js';

type ProcessorServiceOptions = {
  db: Database;
};

const logger = createLogger(runtimeConfig.processor.name);
const STATS_LOG_INTERVAL_MS = 5 * 60 * 1000;

const closeWorker = async (worker: Worker) => {
  await worker.close();
};

export function createProcessorService({ db }: ProcessorServiceOptions) {
  const chatRepository = new ChatRepository(db);
  const stats = {
    received: 0,
    persisted: 0,
    discarded: 0,
  };
  let statsTimer: ReturnType<typeof setInterval> | null = null;
  const validateAuthorQueue = createChatValidateAuthorQueue();
  const decipherMessageTypeQueue = createChatDecipherMessageTypeQueue();
  const validateAddresseeQueue = createChatValidateAddresseeQueue();
  const persistedQueue = createChatPersistedQueue();
  const persistMessageQueue = createChatPersistMessageQueue();
  const logAndResetStats = () => {
    logger.info('5 mins stats', stats);
    stats.received = 0;
    stats.persisted = 0;
    stats.discarded = 0;
  };
  const filterOutWorker = createChatValidateWorker(
    createFilterOutMessageWorkerHandler({
      logger,
      validateAuthorQueue,
      onReceived: () => {
        stats.received += 1;
      },
      onDiscarded: () => {
        stats.discarded += 1;
      },
    }),
  );
  const validateAuthorWorker = createChatValidateAuthorWorker(
    createValidateMessageAuthorWorkerHandler({
      logger,
      decipherMessageTypeQueue,
      onDiscarded: () => {
        stats.discarded += 1;
      },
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
      validateMessageTypeQueue: persistedQueue,
    }),
  );
  const validateMessageTypeWorker = createChatPersistedWorker(
    createValidateMessageTypeWorkerHandler({
      logger,
      persistMessageQueue,
    }),
  );

  const persistedWorker = createChatPersistMessageWorker(
    createPersistMessageWorkerHandler({
      chatRepository,
      logger,
      onPersisted: () => {
        stats.persisted += 1;
      },
    }),
  );

  return {
    async start() {
      statsTimer = setInterval(logAndResetStats, STATS_LOG_INTERVAL_MS);

      logger.info('Processor service started', {
        filterOutQueue: runtimeConfig.queue.chatValidate,
        validateAuthorQueue: runtimeConfig.queue.chatValidateAuthor,
        decipherMessageTypeQueue: runtimeConfig.queue.chatDecipherMessageType,
        validateAddresseeQueue: runtimeConfig.queue.chatValidateAddressee,
        validateMessageTypeQueue: runtimeConfig.queue.chatPersisted,
        persistMessageQueue: runtimeConfig.queue.chatPersistMessage,
      });
    },
    async stop() {
      if (statsTimer) {
        clearInterval(statsTimer);
        statsTimer = null;
      }

      await Promise.all([
        closeWorker(filterOutWorker),
        closeWorker(validateAuthorWorker),
        closeWorker(decipherMessageTypeWorker),
        closeWorker(validateAddresseeWorker),
        closeWorker(validateMessageTypeWorker),
        closeWorker(persistedWorker),
        validateAuthorQueue.close(),
        decipherMessageTypeQueue.close(),
        validateAddresseeQueue.close(),
        persistedQueue.close(),
        persistMessageQueue.close(),
      ]);
    },
  };
}
