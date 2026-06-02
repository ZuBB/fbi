import type { Database } from 'bun:sqlite';
import type { Worker } from 'bullmq';

import {
  createChatPersistedQueue,
  createChatPersistedWorker,
  createChatValidateWorker,
} from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import type { ChatEventEnvelope } from '../../shared/protocol/chat.js';
import { ChatRepository } from './chat-repository.js';

type ProcessorServiceOptions = {
  db: Database;
};

const logger = createLogger(runtimeConfig.processor.name);

const getParseWarnings = (event: ChatEventEnvelope) => {
  const warnings: string[] = [];
  const { originalEvent } = event;

  if (!originalEvent.author.trim()) {
    warnings.push('missing-author');
  }

  if (!originalEvent.message.trim()) {
    warnings.push('missing-message');
  }

  if (!originalEvent.nodeHTML.trim()) {
    warnings.push('missing-node-html');
  }

  if (
    originalEvent.messageType &&
    originalEvent.messageType === originalEvent.message &&
    !originalEvent.addressee
  ) {
    warnings.push('suspicious-message-type');
  }

  return warnings;
};

const closeWorker = async (worker: Worker) => {
  await worker.close();
};

export function createProcessorService({ db }: ProcessorServiceOptions) {
  const chatRepository = new ChatRepository(db);
  const persistedQueue = createChatPersistedQueue();

  const validateWorker = createChatValidateWorker(async (job) => {
    const warnings = getParseWarnings(job.data.event);
    const event: ChatEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        parseWarnings: warnings,
        processedAt: new Date().toISOString(),
      },
    };

    await persistedQueue.add('persist-chat-message', { event });

    logger.info('Validated chat message', {
      messageId: event.messageId,
      parseWarnings: event.serviceFields.parseWarnings,
    });
  });

  const persistedWorker = createChatPersistedWorker(async (job) => {
    await chatRepository.insertChatMessage({
      message_id: job.data.event.messageId,
      author: job.data.event.originalEvent.author,
      message: job.data.event.originalEvent.message,
      addressee: job.data.event.originalEvent.addressee,
      message_type: job.data.event.originalEvent.messageType,
      node_html: job.data.event.originalEvent.nodeHTML,
      occured_at: job.data.event.originalEvent.occuredAt,
      inserted_at: job.data.event.serviceFields.receivedAt,
    });

    logger.info('Persisted chat message', {
      messageId: job.data.event.messageId,
      occuredAt: job.data.event.originalEvent.occuredAt,
    });
  });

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
