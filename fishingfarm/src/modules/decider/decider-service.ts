import {
  createOllamaQuestionQueue,
  createOllamaQuestionWorker,
} from '../../infra/queue/ollama-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  FishingPoliceQuestionsRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncMessageSchedulerCommandResponses,
} from './command-response-schedules.js';
import {
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  PERMANENT_SCHEDULE_IDS,
  schedulePermanentMessageSchedules,
} from './permanent-schedules.js';
import { FishingPoliceDeterministicAnswerService } from './fishing-police-deterministic-answer-service.js';
import { FishingPoliceAnswerService } from './fishing-police-answer-service.js';
import { createFishingPoliceQuestionProcessor } from './fishing-police-question-processor.js';
import type { MessageScheduler } from '../scheduler/index.js';
import {
  FISHING_POLICE_CONFIRMATION_DELAY_MS,
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
} from '../../shared/protocol/fishing-police-challenge.js';

const pollInterval = runtimeConfig.decider.pollIntervalMs;

type DeciderStateContext = {
  commandResponseScheduleMemory: ReturnType<typeof createCommandResponseScheduleMemory>;
  logger: ServiceDependencies['logger'];
  states: StatesTable[];
  scheduler: MessageScheduler;
  statesRepository: StatesRepository;
};

const decideSchedulesFromStates = async (context: DeciderStateContext) => {
  await syncMessageSchedulerCommandResponses({
    logger: context.logger,
    memory: context.commandResponseScheduleMemory,
    scheduler: context.scheduler,
    states: context.states,
    statesRepository: context.statesRepository,
  });

  // Future decider rules go here. They should use stable schedule ids so polling
  // the same state does not create duplicate timers.
};

export function createDeciderService({
  db,
  logger,
  scheduler: messageScheduler,
}: ServiceDependencies & { scheduler: MessageScheduler }) {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const statesRepository = new StatesRepository(db);
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let ollamaQuestionWorker: ReturnType<typeof createOllamaQuestionWorker> | null = null;
  let polling = false;
  const commandResponseScheduleMemory = createCommandResponseScheduleMemory();

  const enqueueOutgoingMessage = async (
    message: string,
    options: { skipCommandSending?: boolean } = {},
  ) => {
    return messageScheduler.ordinal.appendMessage({
      channel: runtimeConfig.chatter.channelUsername,
      skipCommandSending: options.skipCommandSending,
      message,
    });
  };

  const scheduleFishingPoliceAnswer = async (message: string) => {
    const delaySeconds = Math.floor(Math.random() * 5) + 3;
    const scheduledMessage = {
      channel: runtimeConfig.chatter.channelUsername,
      message,
    };
    return messageScheduler.timed.scheduleMessageAfterSeconds(
      scheduledMessage,
      delaySeconds,
      ({ occurrenceId }) => {
        messageScheduler.urgent.appendMessage({
          ...scheduledMessage,
          originOccurrenceId: occurrenceId,
        });
      },
    ).occurrenceId;
  };

  const fishingPoliceAnswerService = new FishingPoliceAnswerService();
  const fishingPoliceDeterministicAnswerService = new FishingPoliceDeterministicAnswerService();
  const handleFishingPoliceChallengeJob = createFishingPoliceQuestionProcessor({
    answerService: fishingPoliceAnswerService,
    deterministicAnswerService: fishingPoliceDeterministicAnswerService,
    enqueueOutgoingMessage: scheduleFishingPoliceAnswer,
    logger,
    ollamaQuestionQueue,
    questionsRepository: fishingPoliceQuestionsRepository,
  });

  const unsubscribeSent = messageScheduler.onSent((message) => {
    if (message.originSeriesId) {
      markIssuedCommandResponseSchedule(commandResponseScheduleMemory, message.originSeriesId);
    }
    void (async () => {
      const sentAt = new Date().toISOString();
      const matched = await fishingPoliceQuestionsRepository.markQueuedAttemptSent(
        message.id,
        sentAt,
      );
      if (!matched) return;
      await ollamaQuestionQueue.add(
        FISHING_POLICE_CONFIRMATION_JOB_NAME,
        {
          addressee: matched.question.addressee,
          deadlineAt: matched.question.deadline_at,
          messageId: matched.question.message_id,
          questionId: matched.question.id,
          sentAt,
        },
        {
          delay: FISHING_POLICE_CONFIRMATION_DELAY_MS,
          jobId: `ollama-confirmation-${matched.question.id}-${sentAt.replace(/[^A-Za-z0-9_-]/g, '-')}`,
        },
      );
    })().catch((error) => logger.error('Failed to confirm delivered fishing-police answer', error));
  });

  return {
    async start() {
      const weatherSeriesActive = schedulePermanentMessageSchedules({
        scheduler: messageScheduler,
        logger,
      });
      if (weatherSeriesActive) {
        const issuedWeather = await issuePermanentCommandsDueOnStart({
          enqueueOutgoingMessage,
          logger,
        });
        if (issuedWeather) {
          messageScheduler.timed.reschedule(PERMANENT_SCHEDULE_IDS.hourlyWeather, {
            type: 'series',
            everySeconds: 60 * 60,
            startAt: new Date(getNextHourlyWeatherRunAtMs()),
          });
        }
      }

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
            scheduler: messageScheduler,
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

      unsubscribeSent();
      if (ollamaQuestionWorker) {
        await ollamaQuestionWorker.close();
        ollamaQuestionWorker = null;
      }

      await ollamaQuestionQueue.close();
    },
  };
}
