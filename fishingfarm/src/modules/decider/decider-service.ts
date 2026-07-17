import {
  createOllamaQuestionQueue,
  createOllamaQuestionWorker,
} from '../../infra/queue/ollama-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  FishingPoliceQuestionsRepository,
  BuffsRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import {
  PLAYER_BUFFS_STATE,
  TWO_DAY_EVENT_STATE,
  BOAT_STATE,
  SOURCE_BUFFS_STATE_PREFIX,
  isPlayerBuffsState,
  isSourceBuffsState,
  isTwoDayEventState,
  type SourceBuffsState,
} from '../../shared/protocol/current-buffs.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncMessageSchedulerCommandResponses,
} from './command-response-schedules.js';
import {
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  issueBuffsCommandOnStart,
  PERMANENT_SCHEDULE_IDS,
  schedulePermanentMessageSchedules,
} from './permanent-schedules.js';
import { FishingPoliceDeterministicAnswerService } from './police-question/fishing-police-deterministic-answer-service.js';
import { FishingPoliceAnswerService } from './police-question/fishing-police-answer-service.js';
import { createFishingPoliceQuestionProcessor } from './police-question/fishing-police-question-processor.js';
import type { MessageScheduler } from '../scheduler/index.js';
import {
  FISHING_POLICE_CONFIRMATION_DELAY_MS,
  FISHING_POLICE_CONFIRMATION_JOB_NAME,
} from '../../shared/protocol/fishing-police-challenge.js';
import { syncLocationMovementDecision } from './location-movement-decision.js';

type DeciderStateContext = {
  buffs: ReturnType<BuffsRepository['findAllCurrent']>;
  buffsRepository: BuffsRepository;
  commandResponseScheduleMemory: ReturnType<typeof createCommandResponseScheduleMemory>;
  logger: ServiceDependencies['logger'];
  states: StatesTable[];
  scheduler: MessageScheduler;
  statesRepository: StatesRepository;
};

const pollInterval = runtimeConfig.decider.pollIntervalMs;

const parseStoredState = (row: StatesTable | undefined): unknown => {
  if (!row) return null;
  try {
    return JSON.parse(row.state) as unknown;
  } catch {
    return null;
  }
};

const decideSchedulesFromStates = async (context: DeciderStateContext): Promise<void> => {
  await syncMessageSchedulerCommandResponses({
    logger: context.logger,
    memory: context.commandResponseScheduleMemory,
    scheduler: context.scheduler,
    states: context.states,
    buffs: context.buffs,
    statesRepository: context.statesRepository,
  });

  await syncLocationMovementDecision({
    buffsRepository: context.buffsRepository,
    logger: context.logger,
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
}: ServiceDependencies & { scheduler: MessageScheduler }): { start(): Promise<void>; stop(): Promise<void>; } {
  const fishingPoliceQuestionsRepository = new FishingPoliceQuestionsRepository(db);
  const statesRepository = new StatesRepository(db);
  const buffsRepository = new BuffsRepository(db);
  const ollamaQuestionQueue = createOllamaQuestionQueue();
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let ollamaQuestionWorker: ReturnType<typeof createOllamaQuestionWorker> | null = null;
  let polling = false;
  const commandResponseScheduleMemory = createCommandResponseScheduleMemory();

  const enqueueOutgoingMessage = async (
    message: string,
    options: { skipCommandSending?: boolean } = {},
  ): Promise<string> => {
    return messageScheduler.ordinal.appendMessage({
      channel: runtimeConfig.chatter.channelUsername,
      skipCommandSending: options.skipCommandSending,
      message,
    });
  };

  const scheduleFishingPoliceAnswer = async (message: string): Promise<string> => {
    const delaySeconds = Math.floor(Math.random() * 4) + 2;
    const scheduledMessage = {
      channel: runtimeConfig.chatter.channelUsername,
      message,
    };
    return messageScheduler.timed.scheduleMessageAfterSeconds(
      scheduledMessage,
      delaySeconds,
      ({ occurrenceId }): void => {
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

  const unsubscribeSent = messageScheduler.onSent((message): void => {
    if (message.originSeriesId) {
      markIssuedCommandResponseSchedule(commandResponseScheduleMemory, message.originSeriesId);
    }
    void (async (): Promise<void> => {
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
    })().catch((error): void => logger.error('Failed to confirm delivered fishing-police answer', error));
  });

  return {
    async start(): Promise<void> {
      await issueBuffsCommandOnStart({ enqueueOutgoingMessage, logger });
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
      ollamaQuestionWorker.on('failed', (job, error): void => {
        logger.error('Ollama question job failed', {
          error,
          jobId: job?.id,
          messageId: job?.data.messageId,
          attemptsMade: job?.attemptsMade,
          deadlineAt: job?.data.deadlineAt,
        });
      });
      ollamaQuestionWorker.on('error', (error): void => {
        logger.error('Ollama question worker error', error);
      });

      // oxlint-disable-next-line complexity
      const pollStates = async (): Promise<void> => {
        if (polling) return;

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
          const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
          const playerBuffs = parseStoredState(states.find((row): boolean =>
            row.object_type === PLAYER_BUFFS_STATE && row.player?.toLowerCase() === targetPlayer,
          ));
          const event = parseStoredState(states.find((row): boolean => row.object_type === TWO_DAY_EVENT_STATE));
          buffsRepository.replacePlayerProjection(
            isPlayerBuffsState(playerBuffs) ? playerBuffs.effects : [],
          );
          const sourceEffects = new Map<string, SourceBuffsState['effects']>();
          for (const row of states) {
            if (!row.object_type.startsWith(SOURCE_BUFFS_STATE_PREFIX)) continue;
            const sourceState = parseStoredState(row);
            if (!isSourceBuffsState(sourceState)) continue;
            sourceEffects.set(
              sourceState.source,
              [...(sourceEffects.get(sourceState.source) ?? []), ...sourceState.effects],
            );
          }
          const boat = parseStoredState(states.find((row): boolean => row.object_type === BOAT_STATE));
          if (boat && typeof boat === 'object' && Array.isArray((boat as { effects?: unknown }).effects)) {
            sourceEffects.set('boat', (boat as { effects: SourceBuffsState['effects'] }).effects);
          }
          for (const [source, effects] of sourceEffects) {
            buffsRepository.replaceSourceProjection(source, effects);
          }
          buffsRepository.replaceTwoDayEventProjection(
            isTwoDayEventState(event) && event.name === 'Штиль',
          );
          const buffs = buffsRepository.findAllCurrent();

          await decideSchedulesFromStates({
            buffs,
            buffsRepository,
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
      pollTimer = setInterval((): void => {
        void pollStates().catch((error): void => {
          logger.error('Failed to poll decider states', error);
        });
      }, runtimeConfig.decider.pollIntervalMs);

      logger.info('Decider service started. Poll interval: %s ms', pollInterval);
    },
    async stop(): Promise<void> {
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
