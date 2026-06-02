import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type {
  ChatDecipherMessageTypeJobData,
  ChatPersistedJobData,
  ChatValidateAddresseeJobData,
  ChatValidateJobData,
} from '../../shared/protocol/chat.js';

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
  return new Queue<ChatValidateJobData, unknown, string>(
    runtimeConfig.queue.chatValidate,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatValidateWorker(
  processor: ConstructorParameters<typeof Worker<ChatValidateJobData, unknown, string>>[1],
) {
  return new Worker<ChatValidateJobData, unknown, string>(
    runtimeConfig.queue.chatValidate,
    processor,
    { connection },
  );
}

export function createChatDecipherMessageTypeQueue() {
  return new Queue<ChatDecipherMessageTypeJobData, unknown, string>(
    runtimeConfig.queue.chatDecipherMessageType,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatDecipherMessageTypeWorker(
  processor: ConstructorParameters<
    typeof Worker<ChatDecipherMessageTypeJobData, unknown, string>
  >[1],
) {
  return new Worker<ChatDecipherMessageTypeJobData, unknown, string>(
    runtimeConfig.queue.chatDecipherMessageType,
    processor,
    { connection },
  );
}

export function createChatValidateAddresseeQueue() {
  return new Queue<ChatValidateAddresseeJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAddressee,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatValidateAddresseeWorker(
  processor: ConstructorParameters<
    typeof Worker<ChatValidateAddresseeJobData, unknown, string>
  >[1],
) {
  return new Worker<ChatValidateAddresseeJobData, unknown, string>(
    runtimeConfig.queue.chatValidateAddressee,
    processor,
    { connection },
  );
}

export function createChatPersistedQueue() {
  return new Queue<ChatPersistedJobData, unknown, string>(
    runtimeConfig.queue.chatPersisted,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatPersistedWorker(
  processor: ConstructorParameters<typeof Worker<ChatPersistedJobData, unknown, string>>[1],
) {
  return new Worker<ChatPersistedJobData, unknown, string>(
    runtimeConfig.queue.chatPersisted,
    processor,
    { connection },
  );
}
