import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type {
  IncomingIrcMessageJobData,
  OutgoingMessageJobData,
} from '../../shared/protocol/chatter.js';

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

export function createChatterOutgoingQueue() {
  return new Queue<OutgoingMessageJobData, unknown, string>(
    runtimeConfig.queue.chatterOutgoing,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createChatterOutgoingWorker(
  processor: ConstructorParameters<typeof Worker<OutgoingMessageJobData, unknown, string>>[1],
) {
  return new Worker<OutgoingMessageJobData, unknown, string>(
    runtimeConfig.queue.chatterOutgoing,
    processor,
    { connection },
  );
}
