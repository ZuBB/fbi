import {
  Queue,
  Worker,
  type ConnectionOptions,
  type JobsOptions,
} from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { OllamaQuestionJobData } from '../../shared/protocol/fishing-police-challenge.js';

const DEFAULT_JOB_ATTEMPTS = 3;
const RETRY_DELAY_MS = 15_000;
const RETAINED_JOB_COUNT = 100;

const defaultJobOptions: JobsOptions = {
  attempts: DEFAULT_JOB_ATTEMPTS,
  backoff: {
    type: 'fixed',
    delay: RETRY_DELAY_MS,
  },
  removeOnComplete: RETAINED_JOB_COUNT,
  removeOnFail: RETAINED_JOB_COUNT,
};

const connection: ConnectionOptions = {
  host: runtimeConfig.redis.host,
  port: runtimeConfig.redis.port,
  maxRetriesPerRequest: runtimeConfig.redis.maxRetriesPerRequest,
};

export function createOllamaQuestionQueue(): Queue<
  OllamaQuestionJobData,
  unknown,
  string,
  OllamaQuestionJobData,
  unknown,
  string
> {
  return new Queue<OllamaQuestionJobData, unknown>(
    runtimeConfig.queue.ollamaQuestions,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createOllamaQuestionWorker(
  processor: ConstructorParameters<
    typeof Worker<OllamaQuestionJobData, unknown, string>
  >[1],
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
