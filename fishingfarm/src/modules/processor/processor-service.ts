import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  WeatherRepository,
} from '../../infra/db/index.js';
import type { ServiceDependencies } from '../../shared/index.js';
import {
  createChatterIncomingWorker,
} from '../../infra/queue/chat-queues.js';
import { createOllamaQuestionQueue } from '../../infra/queue/ollama-queues.js';
import { createHandlersDispatcher } from './handlers/index.js';
import { toMessageJobData } from './processor-ingress.js';
import type { MessageScheduler } from '../scheduler/index.js';

const FAILED_VALUE = 'failed';
const ERROR_VALUE = 'error';
const STALLED_VALUE = 'stalled';


export function createProcessorService({
  db,
  logger,
  scheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }): { start(): Promise<void>; stop(): Promise<void>; } {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const weatherRepository = new WeatherRepository(db);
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

  const incomingWorker = createChatterIncomingWorker(async (job): Promise<void> => {
    await dispatcher.process(toMessageJobData(job.data));
  });
  incomingWorker.on(FAILED_VALUE, (job, error): void => {
    logger.error('Incoming message job failed', {
      event: 'processor.job_failed',
      jobId: job?.id,
      messageId: job?.data.tags.id,
      attempt: job?.attemptsMade,
      error,
    });
  });
  incomingWorker.on(ERROR_VALUE, (error): void => {
    logger.error('Incoming message worker error', { event: 'processor.worker_error', error });
  });
  incomingWorker.on(STALLED_VALUE, (jobId): void => {
    logger.warn('Incoming message job stalled', { event: 'processor.job_stalled', jobId });
  });

  return {
    async start(): Promise<void> {
      weatherRepository.rebuildFromStates();
      logger.info('Processor service started; single incoming worker initialized', { event: 'processor.started' });
    },
    async stop(): Promise<void> {
      await incomingWorker.close();
      await ollamaQuestionQueue.close();
    },
  };
}
