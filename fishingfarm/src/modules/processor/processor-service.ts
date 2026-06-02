import type { Database } from 'bun:sqlite';
import type { Worker } from 'bullmq';

import {
  createChatDecipherMessageTypeQueue,
  createChatDecipherMessageTypeWorker,
  createChatNormalizeMessageQueue,
  createChatNormalizeMessageWorker,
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
import { createNormalizeMessageWorkerHandler } from './workers/01-normalize-message.js';
import { createValidateMessageAuthorWorkerHandler } from './workers/02-validate-message-author.js';
import { createDetectBotMessageTypeWorkerHandler } from './workers/03-detect-bot-message-type.js';
import { createValidateMessageAddresseeWorkerHandler } from './workers/04-validate-message-addressee.js';
import { createValidateMessageTypeWorkerHandler } from './workers/05-validate-message-type.js';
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
  const normalizeMessageQueue = createChatNormalizeMessageQueue();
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
      normalizeMessageQueue,
      onReceived: () => {
        stats.received += 1;
      },
      onDiscarded: () => {
        stats.discarded += 1;
      },
    }),
  );
  const normalizeMessageWorker = createChatNormalizeMessageWorker(
    createNormalizeMessageWorkerHandler({
      logger,
      validateAuthorQueue,
    }),
  );
  const validateAuthorWorker = createChatValidateAuthorWorker(
    createValidateMessageAuthorWorkerHandler({
      logger,
      detectBotMessageTypeQueue: decipherMessageTypeQueue,
      onDiscarded: () => {
        stats.discarded += 1;
      },
    }),
  );
  const decipherMessageTypeWorker = createChatDecipherMessageTypeWorker(
    createDetectBotMessageTypeWorkerHandler({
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
        normalizeMessageQueue: runtimeConfig.queue.chatNormalizeMessage,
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
        closeWorker(normalizeMessageWorker),
        closeWorker(validateAuthorWorker),
        closeWorker(decipherMessageTypeWorker),
        closeWorker(validateAddresseeWorker),
        closeWorker(validateMessageTypeWorker),
        closeWorker(persistedWorker),
        normalizeMessageQueue.close(),
        validateAuthorQueue.close(),
        decipherMessageTypeQueue.close(),
        validateAddresseeQueue.close(),
        persistedQueue.close(),
        persistMessageQueue.close(),
      ]);
    },
  };
}
