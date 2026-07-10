import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { IncomingIrcMessageJobData } from '../../shared/protocol/chatter.js';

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

export function createChatterIncomingQueue() {
  return new Queue<IncomingIrcMessageJobData, unknown, string>(
    runtimeConfig.queue.chatterIncoming,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatterIncomingWorker(
  processor: ConstructorParameters<typeof Worker<IncomingIrcMessageJobData, unknown, string>>[1],
) {
  return new Worker<IncomingIrcMessageJobData, unknown, string>(
    runtimeConfig.queue.chatterIncoming,
    processor,
    { connection },
  );
}
