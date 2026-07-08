import {
  ChatRepository,
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  OutgoingMessagesRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import { StatsDispatcher } from '../../shared/index.js';
import type { ServiceDependencies } from '../../shared/index.js';
import {
  createChatterIncomingWorker,
  createChatterOutgoingQueue,
} from '../../infra/queue/chat-queues.js';
import { createOllamaQuestionQueue } from '../../infra/queue/ollama-queues.js';
import { createHandlersDispatcher } from './handlers/index.js';
import { toMessageJobData } from './processor-ingress.js';
import type { HandlerDiscard } from './handlers/handlers-dispatcher.js';

const STATS_LOG_INTERVAL = 5 * 60 * 1000;
const STATS_FIELDS = ['received', 'persisted', 'discarded'] as const;

export function createProcessorService({ db, logger }: ServiceDependencies) {
  const chatRepository = new ChatRepository(db);
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const outgoingMessagesRepository = new OutgoingMessagesRepository(db);
  const statesRepository = new StatesRepository(db);
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  const outgoingMessageQueue = createChatterOutgoingQueue();
  const stats = new StatsDispatcher({ fields: STATS_FIELDS, logger, interval: STATS_LOG_INTERVAL });
  const dispatcher = createHandlersDispatcher({
    logger,
    ollamaQuestionQueue,
    outgoingMessageQueue,
    repositories: {
      chatRepository,
      fishingPoliceQuestionsRepository,
      goodsRepository,
      outgoingMessagesRepository,
      statesRepository,
    },
    hooks: {
      onReceived: () => {
        stats.increment('received');
      },
      onDiscarded: (discard: HandlerDiscard) => {
        stats.increment('discarded');

        const message = discard.event.transformedEvent.message;
        logger.info('Message discarded:', message);
      },
      onCompleted: () => {
        stats.increment('persisted');
      },
    },
  });

  const incomingWorker = createChatterIncomingWorker(async (job) => {
    await dispatcher.process(toMessageJobData(job.data));
  });

  return {
    async start() {
      stats.start();

      logger.info('Processor service started; single incoming worker initialized');
    },
    async stop() {
      stats.stop();

      await incomingWorker.close();
      await ollamaQuestionQueue.close();
      await outgoingMessageQueue.close();
    },
  };
}
