import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { OllamaQuestionJobData } from '../../shared/protocol/fishing-police-challenge.js';

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  backoff: {
    type: 'fixed',
    delay: 15_000,
  },
  removeOnComplete: 100,
  removeOnFail: 100,
};

const connection: ConnectionOptions = {
  host: runtimeConfig.redis.host,
  port: runtimeConfig.redis.port,
  maxRetriesPerRequest: runtimeConfig.redis.maxRetriesPerRequest,
};

export function createOllamaQuestionQueue(): Queue<OllamaQuestionJobData, unknown, string, OllamaQuestionJobData, unknown, string> {
  return new Queue<OllamaQuestionJobData, unknown>(
    runtimeConfig.queue.ollamaQuestions,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createOllamaQuestionWorker(
  processor: ConstructorParameters<typeof Worker<OllamaQuestionJobData, unknown, string>>[1],
): Worker<OllamaQuestionJobData, unknown> {
  return new Worker<OllamaQuestionJobData, unknown>(
    runtimeConfig.queue.ollamaQuestions,
    processor,
    {
      connection,
      concurrency: 1,
    },
  );
}
