import {
  Queue,
  Worker,
  type ConnectionOptions,
  type JobsOptions,
} from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { IncomingIrcMessageJobData } from '../../shared/protocol/chatter.js';

const DEFAULT_JOB_ATTEMPTS = 3;
const RETAINED_JOB_COUNT = 100;

const defaultJobOptions: JobsOptions = {
  attempts: DEFAULT_JOB_ATTEMPTS,
  removeOnComplete: RETAINED_JOB_COUNT,
  removeOnFail: RETAINED_JOB_COUNT,
};

const connection: ConnectionOptions = {
  host: runtimeConfig.redis.host,
  port: runtimeConfig.redis.port,
  maxRetriesPerRequest: runtimeConfig.redis.maxRetriesPerRequest,
};

export function createChatterIncomingQueue(): Queue<
  IncomingIrcMessageJobData,
  unknown,
  string,
  IncomingIrcMessageJobData,
  unknown,
  string
> {
  return new Queue<IncomingIrcMessageJobData, unknown>(
    runtimeConfig.queue.chatterIncoming,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatterIncomingWorker(
  processor: ConstructorParameters<
    typeof Worker<IncomingIrcMessageJobData, unknown, string>
  >[1],
): Worker<IncomingIrcMessageJobData, unknown> {
  return new Worker<IncomingIrcMessageJobData, unknown>(
    runtimeConfig.queue.chatterIncoming,
    processor,
    { connection },
  );
}
