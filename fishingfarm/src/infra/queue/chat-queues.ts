import {
  Queue,
  Worker,
  type ConnectionOptions,
  type JobsOptions,
  type JobType,
} from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { IncomingIrcMessageJobData } from '../../shared/protocol/chatter.js';

const DEFAULT_JOB_ATTEMPTS = 3;
const RETAINED_JOB_COUNT = 100;
const DRAIN_POLL_MS = 250;
const UNFINISHED_JOB_STATES: JobType[] = [
  'waiting',
  'active',
  'delayed',
  'prioritized',
];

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

// Resolves when no incoming chat waits for the processor, or after the timeout.
export async function waitForChatterIncomingDrain(
  timeoutMs: number,
): Promise<boolean> {
  const queue = createChatterIncomingQueue();
  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      const counts = await queue.getJobCounts(...UNFINISHED_JOB_STATES);
      const unfinished = Object.values(counts).reduce(
        (total, count): number => total + count,
        0,
      );

      if (unfinished === 0) {
        return true;
      }

      await Bun.sleep(DRAIN_POLL_MS);
    }

    return false;
  } finally {
    await queue.close();
  }
}
