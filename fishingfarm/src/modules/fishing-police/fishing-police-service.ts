import {
  FishingPoliceQuestionsRepository,
  PlayersRepository,
} from '../../infra/db/index.js';
import {
  createOllamaQuestionQueue,
  createOllamaQuestionWorker,
} from '../../infra/queue/ollama-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { delayFishingPoliceAnswer } from './fishing-police-answer-delay.js';
import { FishingPoliceAnswerService } from './fishing-police-answer-service.js';
import { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import {
  enqueueFishingPoliceConfirmation,
  type FishingPoliceQueue,
} from './fishing-police-jobs.js';
import { createFishingPoliceQuestionProcessor } from './fishing-police-question-processor.js';

const FAILED_VALUE = 'failed';
const ERROR_VALUE = 'error';

type OllamaQuestionWorker = ReturnType<typeof createOllamaQuestionWorker>;

const subscribeToSentAnswers = (options: {
  logger: ServiceDependencies['logger'];
  queue: FishingPoliceQueue;
  questionsRepository: FishingPoliceQuestionsRepository;
  scheduler: MessageScheduler;
}): (() => void) =>
  options.scheduler.onSent((message): void => {
    void (async (): Promise<void> => {
      const sentAt = new Date().toISOString();
      const matched = await options.questionsRepository.markQueuedAttemptSent(
        message.id,
        sentAt,
      );
      if (!matched) return;
      await enqueueFishingPoliceConfirmation(options.queue, {
        addressee: matched.question.addressee,
        deadlineAt: matched.question.deadline_at,
        messageId: matched.question.message_id,
        questionId: matched.question.id,
        sentAt,
      });
    })().catch((error): void =>
      options.logger.error(
        'Failed to confirm delivered fishing-police answer',
        error,
      ),
    );
  });

const attachWorkerLogging = (
  worker: OllamaQuestionWorker,
  logger: ServiceDependencies['logger'],
): void => {
  worker.on(FAILED_VALUE, (job, error): void =>
    logger.error('Ollama question job failed', {
      error,
      jobId: job?.id,
      messageId: job?.data.messageId,
      attemptsMade: job?.attemptsMade,
      deadlineAt: job?.data.deadlineAt,
    }),
  );
  worker.on(ERROR_VALUE, (error): void =>
    logger.error('Ollama question worker error', error),
  );
};

const createExpiryPoller = (
  questionsRepository: FishingPoliceQuestionsRepository,
  logger: ServiceDependencies['logger'],
): { start(): Promise<void>; stop(): void } => {
  let timer: ReturnType<typeof setInterval> | null = null;
  const expire = async (): Promise<void> => {
    const count = await questionsRepository.markExpiredPendingQuestionsFailed(
      new Date().toISOString(),
    );
    if (count > 0)
      logger.info(
        `Marked expired fishing police questions as failed: ${count}`,
      );
  };
  return {
    async start(): Promise<void> {
      await expire();
      timer = setInterval((): void => {
        void expire().catch((error): void =>
          logger.error('Failed to expire fishing police questions', error),
        );
      }, runtimeConfig.background.pollIntervalMs);
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
};

// Answers fishing-police questions on the emergency lane and confirms them
// once the answer has been sent.
export function createFishingPoliceService({
  db,
  logger,
  scheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }): ServiceLifecycle {
  const questionsRepository = new FishingPoliceQuestionsRepository(db);
  const players = new PlayersRepository(db);
  const queue = createOllamaQuestionQueue();
  const handleJob = createFishingPoliceQuestionProcessor({
    answerService: new FishingPoliceAnswerService(),
    deterministicAnswerService: new FishingPoliceDeterministicAnswerService(),
    delayAnswer: delayFishingPoliceAnswer,
    // Answers go out on the emergency lane, from the addressed player, and
    // are resent while Twitch has not confirmed them.
    enqueueOutgoingMessage: async (
      message: string,
      addressee: string,
    ): Promise<string> =>
      scheduler.emergency.appendMessage({
        channel: runtimeConfig.chatter.channelUsername,
        deliveryMode: DeliveryMode.Ensure,
        message,
        playerId: players.findByLogin(addressee)?.id,
      }),
    isOwnPlayer: (addressee: string | null): boolean =>
      players.findByLogin(addressee) !== null,
    logger,
    ollamaQuestionQueue: queue,
    questionsRepository,
  });
  const poller = createExpiryPoller(questionsRepository, logger);
  let unsubscribe: (() => void) | null = null;
  let worker: OllamaQuestionWorker | null = null;
  return {
    async start(): Promise<void> {
      unsubscribe = subscribeToSentAnswers({
        logger,
        queue,
        questionsRepository,
        scheduler,
      });
      worker = createOllamaQuestionWorker(handleJob);
      attachWorkerLogging(worker, logger);
      await poller.start();
    },
    async stop(): Promise<void> {
      poller.stop();
      unsubscribe?.();
      unsubscribe = null;
      if (worker) await worker.close();
      worker = null;
      await queue.close();
    },
  };
}
