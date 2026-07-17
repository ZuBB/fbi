import {
  ChatRepository,
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  StatesRepository,
  BuffsRepository,
  WeatherRepository,
} from '../../infra/db/index.js';
import { StatsDispatcher } from '../../shared/index.js';
import type { ServiceDependencies } from '../../shared/index.js';
import {
  createChatterIncomingWorker,
} from '../../infra/queue/chat-queues.js';
import { createOllamaQuestionQueue } from '../../infra/queue/ollama-queues.js';
import { createHandlersDispatcher } from './handlers/index.js';
import { toMessageJobData } from './processor-ingress.js';
import type { HandlerDiscard } from './handlers/handlers-dispatcher.js';
import type { MessageScheduler } from '../scheduler/index.js';

const STATS_LOG_INTERVAL = 5 * 60 * 1000;
const STATS_FIELDS = ['received', 'persisted', 'discarded'] as const;

export function createProcessorService({
  db,
  logger,
  scheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }): { start(): Promise<void>; stop(): Promise<void>; } {
  const chatRepository = new ChatRepository(db);
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const statesRepository = new StatesRepository(db);
  const buffsRepository = new BuffsRepository(db);
  const weatherRepository = new WeatherRepository(db);
  weatherRepository.rebuildFromStates();
  buffsRepository.getLocationState();
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  const stats = new StatsDispatcher({ fields: STATS_FIELDS, logger, interval: STATS_LOG_INTERVAL });
  const dispatcher = createHandlersDispatcher({
    logger,
    ollamaQuestionQueue,
    scheduler,
    repositories: {
      chatRepository,
      fishingPoliceQuestionsRepository,
      goodsRepository,
      statesRepository,
      buffsRepository,
      weatherRepository,
    },
    hooks: {
      onReceived: (): void => {
        stats.increment('received');
      },
      onDiscarded: (discard: HandlerDiscard): void => {
        stats.increment('discarded');

        const message = discard.event.transformedEvent.message;
        logger.info('Message discarded:', message);
      },
      onCompleted: (): void => {
        stats.increment('persisted');
      },
    },
  });

  const incomingWorker = createChatterIncomingWorker(async (job): Promise<void> => {
    await dispatcher.process(toMessageJobData(job.data));
  });

  return {
    async start(): Promise<void> {
      stats.start();

      logger.info('Processor service started; single incoming worker initialized');
    },
    async stop(): Promise<void> {
      stats.stop();

      await incomingWorker.close();
      await ollamaQuestionQueue.close();
    },
  };
}
