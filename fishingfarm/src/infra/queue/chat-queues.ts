import type { Redis } from 'ioredis';
import { Queue, Worker, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ChatIngressPayload } from '../../shared/protocol/chat.js';

export type PersistChatJobData = {
  payload: ChatIngressPayload;
  receivedAt: string;
};

export type AnalyzeChatJobData = {
  chatMessageId: number;
};

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  removeOnComplete: 100,
  removeOnFail: 100,
};

export function createChatIngressQueue(connection: Redis) {
  return new Queue<PersistChatJobData>(runtimeConfig.queue.chatIngress, {
    connection,
    defaultJobOptions,
  });
}

export function createChatAnalysisQueue(connection: Redis) {
  return new Queue<AnalyzeChatJobData>(runtimeConfig.queue.chatAnalysis, {
    connection,
    defaultJobOptions,
  });
}

export function createChatIngressWorker(
  connection: Redis,
  processor: ConstructorParameters<typeof Worker<PersistChatJobData>>[1],
) {
  return new Worker<PersistChatJobData>(
    runtimeConfig.queue.chatIngress,
    processor,
    { connection },
  );
}

export function createChatAnalysisWorker(
  connection: Redis,
  processor: ConstructorParameters<typeof Worker<AnalyzeChatJobData>>[1],
) {
  return new Worker<AnalyzeChatJobData>(
    runtimeConfig.queue.chatAnalysis,
    processor,
    { connection },
  );
}
