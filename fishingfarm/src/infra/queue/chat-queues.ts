import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { MessageJobData } from '../../shared/protocol/chat.js';

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  removeOnComplete: 100,
  removeOnFail: 100,
};

const connection: ConnectionOptions = {
  host: runtimeConfig.redis.host,
  port: runtimeConfig.redis.port,
  maxRetriesPerRequest: runtimeConfig.redis.maxRetriesPerRequest,
};

export function createChatIngressQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidate,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatValidateWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidate,
    processor,
    { connection },
  );
}

export function createChatNormalizeMessageQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatNormalizeMessage,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatNormalizeMessageWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatNormalizeMessage,
    processor,
    { connection },
  );
}

export function createChatValidateAuthorQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAuthor,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatValidateAuthorWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAuthor,
    processor,
    { connection },
  );
}

export function createChatDecipherMessageTypeQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatDecipherMessageType,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatDecipherMessageTypeWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatDecipherMessageType,
    processor,
    { connection },
  );
}

export function createChatValidateAddresseeQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAddressee,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatValidateAddresseeWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAddressee,
    processor,
    { connection },
  );
}

export function createChatPersistedQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatPersisted,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatPersistedWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatPersisted,
    processor,
    { connection },
  );
}

export function createChatPersistMessageQueue() {
  return new Queue<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatPersistMessage,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatPersistMessageWorker(
  processor: ConstructorParameters<typeof Worker<MessageJobData, unknown, string>>[1],
) {
  return new Worker<MessageJobData, unknown, string>(
    runtimeConfig.queue.chatPersistMessage,
    processor,
    { connection },
  );
}
