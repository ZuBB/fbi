import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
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

type ProcessorStats = StatsDispatcher<(typeof STATS_FIELDS)[number]>;

const createDispatcherHooks = (
  stats: ProcessorStats,
  logger: ServiceDependencies['logger'],
): {
  onReceived(): void;
  onDiscarded(discard: HandlerDiscard): void;
  onCompleted(): void;
} => ({
  onReceived: (): void => stats.increment('received'),
  onDiscarded: (discard: HandlerDiscard): void => {
    stats.increment('discarded');
    logger.info('Message discarded:', discard.event.transformedEvent.message);
  },
  onCompleted: (): void => stats.increment('persisted'),
});

export function createProcessorService({
  db,
  logger,
  scheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }): { start(): Promise<void>; stop(): Promise<void>; } {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const weatherRepository = new WeatherRepository(db);
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  const stats = new StatsDispatcher({ fields: STATS_FIELDS, logger, interval: STATS_LOG_INTERVAL });
  const dispatcher = createHandlersDispatcher({
    logger,
    db,
    ollamaQuestionQueue,
    scheduler,
    repositories: {
      fishingPoliceQuestionsRepository,
      goodsRepository,
    },
    hooks: createDispatcherHooks(stats, logger),
  });

  const incomingWorker = createChatterIncomingWorker(async (job): Promise<void> => {
    await dispatcher.process(toMessageJobData(job.data));
  });

  return {
    async start(): Promise<void> {
      weatherRepository.rebuildFromStates();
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
