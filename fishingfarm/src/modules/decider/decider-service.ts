import { createChatterOutgoingQueue } from '../../infra/queue/chat-queues.js';
import {
  createOllamaQuestionQueue,
  createOllamaQuestionWorker,
} from '../../infra/queue/ollama-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  FishingPoliceQuestionsRepository,
  OutgoingMessagesRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncCommandResponseSchedules,
} from './command-response-schedules.js';
import { DeciderScheduler } from './decider-scheduler.js';
import {
  issuePermanentCommandsDueOnStart,
  schedulePermanentSchedules,
} from './permanent-schedules.js';
import { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import { FishingPoliceAnswerService } from './fishing-police-answer-service.js';
import { createFishingPoliceQuestionProcessor } from './fishing-police-question-processor.js';

const pollInterval = runtimeConfig.decider.pollIntervalMs;

type DeciderStateContext = {
  commandResponseScheduleMemory: ReturnType<typeof createCommandResponseScheduleMemory>;
  logger: ServiceDependencies['logger'];
  states: StatesTable[];
  scheduler: DeciderScheduler;
  statesRepository: StatesRepository;
};

const decideSchedulesFromStates = async (context: DeciderStateContext) => {
  await syncCommandResponseSchedules({
    logger: context.logger,
    memory: context.commandResponseScheduleMemory,
    scheduler: context.scheduler,
    states: context.states,
    statesRepository: context.statesRepository,
  });

  // Future decider rules go here. They should use stable schedule ids so polling
  // the same state does not create duplicate timers.
};

export function createDeciderService({ db, logger }: ServiceDependencies) {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const statesRepository = new StatesRepository(db);
  const outgoingMessagesRepository = new OutgoingMessagesRepository(db);
  const outgoingQueue = createChatterOutgoingQueue();
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let ollamaQuestionWorker: ReturnType<typeof createOllamaQuestionWorker> | null = null;
  let polling = false;
  const commandResponseScheduleMemory = createCommandResponseScheduleMemory();

  const enqueueOutgoingMessage = async (
    message: string,
    options: { skipCommandSending?: boolean } = {},
  ) => {
    const outgoingMessageId = await outgoingMessagesRepository.createOutgoingMessage({
      channel: runtimeConfig.chatter.channelUsername,
      skipCommandSending: options.skipCommandSending,
      message,
    });

    await outgoingQueue.add('send-outgoing-message', { outgoingMessageId });
  };

  const fishingPoliceAnswerService = new FishingPoliceAnswerService();
  const fishingPoliceDeterministicAnswerService = new FishingPoliceDeterministicAnswerService();
  const handleFishingPoliceChallengeJob = createFishingPoliceQuestionProcessor({
    answerService: fishingPoliceAnswerService,
    deterministicAnswerService: fishingPoliceDeterministicAnswerService,
    enqueueOutgoingMessage,
    logger,
    ollamaQuestionQueue,
    questionsRepository: fishingPoliceQuestionsRepository,
  });

  const scheduler = new DeciderScheduler(async (schedule) => {
    await enqueueOutgoingMessage(schedule.command, {
      skipCommandSending: schedule.skipCommandSending,
    });
    markIssuedCommandResponseSchedule(commandResponseScheduleMemory, schedule.id);

    logger.info('Issued scheduled command', {
      scheduleId: schedule.id,
      command: schedule.command,
      skipCommandSending: schedule.skipCommandSending,
      runCount: schedule.runCount + 1,
    });
  }, logger);

  return {
    async start() {
      await issuePermanentCommandsDueOnStart({ enqueueOutgoingMessage, logger });
      await schedulePermanentSchedules({ scheduler, logger, statesRepository });

      ollamaQuestionWorker = createOllamaQuestionWorker(
        handleFishingPoliceChallengeJob,
      );
      ollamaQuestionWorker.on('failed', (job, error) => {
        logger.error('Ollama question job failed', {
          error,
          jobId: job?.id,
          messageId: job?.data.messageId,
          attemptsMade: job?.attemptsMade,
          deadlineAt: job?.data.deadlineAt,
        });
      });
      ollamaQuestionWorker.on('error', (error) => {
        logger.error('Ollama question worker error', error);
      });

      const pollStates = async () => {
        if (polling) {
          return;
        }

        polling = true;

        try {
          const expiredQuestionCount = await fishingPoliceQuestionsRepository
            .markExpiredPendingQuestionsFailed(new Date().toISOString());

          if (expiredQuestionCount > 0) {
            logger.info('Marked expired fishing police questions as failed', {
              count: expiredQuestionCount,
            });
          }

          const states = await statesRepository.findCurrentStates();

          await decideSchedulesFromStates({
            commandResponseScheduleMemory,
            logger,
            states,
            scheduler,
            statesRepository,
          });
        } finally {
          polling = false;
        }
      };

      await pollStates();
      pollTimer = setInterval(() => {
        void pollStates().catch((error) => {
          logger.error('Failed to poll decider states', error);
        });
      }, runtimeConfig.decider.pollIntervalMs);

      logger.info('Decider service started. Poll interval: %s ms', pollInterval);
    },
    async stop() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }

      scheduler.stop();
      if (ollamaQuestionWorker) {
        await ollamaQuestionWorker.close();
        ollamaQuestionWorker = null;
      }

      await outgoingQueue.close();
      await ollamaQuestionQueue.close();
    },
  };
}
