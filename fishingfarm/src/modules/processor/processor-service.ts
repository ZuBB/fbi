import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
} from '../../infra/db/index.js';
import { createChatterIncomingWorker } from '../../infra/queue/chat-queues.js';
import { createOllamaQuestionQueue } from '../../infra/queue/ollama-queues.js';
import type { ServiceDependencies } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { createHandlersDispatcher } from './handlers/index.js';
import { isStaleMessage, toMessageJobData } from './processor-ingress.js';

const FAILED_VALUE = 'failed';
const ERROR_VALUE = 'error';
const STALLED_VALUE = 'stalled';
// A drained backlog can hold thousands of stale messages; log a few of them.
const STALE_LOG_EVERY = 100;

export function createProcessorService({
  db,
  logger,
  onProcessed,
  scheduler,
}: ServiceDependencies & {
  // Called after a message's pipeline has committed, so readers see its facts.
  onProcessed?: () => void;
  scheduler: MessageScheduler;
}): {
  start(): Promise<void>;
  stop(): Promise<void>;
} {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(
    db,
  );
  const goodsRepository = new GoodsRepository(db);
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  const dispatcher = createHandlersDispatcher({
    logger,
    db,
    ollamaQuestionQueue,
    scheduler,
    repositories: {
      fishingPoliceQuestionsRepository,
      goodsRepository,
    },
  });

  let skippedStale = 0;
  const incomingWorker = createChatterIncomingWorker(
    async (job): Promise<void> => {
      const event = toMessageJobData(job.data);

      if (isStaleMessage(event)) {
        skippedStale += 1;

        if (skippedStale % STALE_LOG_EVERY === 1) {
          logger.info('Skipped a message older than two days', {
            messageId: event.messageId,
            occurredAt: event.occuredAt,
            skippedStale,
          });
        }

        return;
      }

      await dispatcher.process(event);
      onProcessed?.();
    },
  );
  incomingWorker.on(FAILED_VALUE, (job, error): void => {
    logger.error('Incoming message job failed', {
      jobId: job?.id,
      messageId: job?.data.tags.id,
      attempt: job?.attemptsMade,
      error,
    });
  });
  incomingWorker.on(ERROR_VALUE, (error): void => {
    logger.error('Incoming message worker error', error);
  });
  incomingWorker.on(STALLED_VALUE, (jobId): void => {
    logger.warn(`Incoming message job stalled: ${jobId}`);
  });

  return {
    async start(): Promise<void> {
      logger.info(
        'Processor service started; single incoming worker initialized',
      );
    },
    async stop(): Promise<void> {
      await incomingWorker.close();
      await ollamaQuestionQueue.close();
    },
  };
}
