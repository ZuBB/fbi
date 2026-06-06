import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type {
  IncomingIrcMessageJobData,
  OutgoingMessageJobData,
} from '../../shared/protocol/communicator.js';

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

export function createCommunicatorIncomingQueue() {
  return new Queue<IncomingIrcMessageJobData, unknown, string>(
    runtimeConfig.queue.communicatorIncoming,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createCommunicatorIncomingWorker(
  processor: ConstructorParameters<typeof Worker<IncomingIrcMessageJobData, unknown, string>>[1],
) {
  return new Worker<IncomingIrcMessageJobData, unknown, string>(
    runtimeConfig.queue.communicatorIncoming,
    processor,
    { connection },
  );
}

export function createCommunicatorOutgoingQueue() {
  return new Queue<OutgoingMessageJobData, unknown, string>(
    runtimeConfig.queue.communicatorOutgoing,
    {
      connection,
      defaultJobOptions,
    },
  );
}

export function createCommunicatorOutgoingWorker(
  processor: ConstructorParameters<typeof Worker<OutgoingMessageJobData, unknown, string>>[1],
) {
  return new Worker<OutgoingMessageJobData, unknown, string>(
    runtimeConfig.queue.communicatorOutgoing,
    processor,
    { connection },
  );
}
