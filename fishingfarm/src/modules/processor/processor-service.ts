import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
} from '../../infra/db/index.js';
import { createChatterIncomingWorker } from '../../infra/queue/chat-queues.js';
import { createOllamaQuestionQueue } from '../../infra/queue/ollama-queues.js';
import type { ServiceDependencies } from '../../shared/index.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { createHandlersDispatcher } from './handlers/index.js';
import { toMessageJobData } from './processor-ingress.js';

const FAILED_VALUE = 'failed';
const ERROR_VALUE = 'error';
const STALLED_VALUE = 'stalled';

export function createProcessorService({
  db,
  legacyReactions = true,
  logger,
  onProcessed,
  scheduler,
}: ServiceDependencies & {
  legacyReactions?: boolean;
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
    legacyReactions,
    logger,
    db,
    ollamaQuestionQueue,
    scheduler,
    repositories: {
      fishingPoliceQuestionsRepository,
      goodsRepository,
    },
  });

  const incomingWorker = createChatterIncomingWorker(
    async (job): Promise<void> => {
      await dispatcher.process(toMessageJobData(job.data));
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
