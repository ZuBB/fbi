// oxlint-disable max-lines -- state rebuilding and decision polling share one service
import {
  FishingPoliceQuestionsRepository,
  BuffsRepository,
  OccupationSnapshotsRepository,
  StatesRepository,
} from '../../infra/db/index.js';
import type { StatesTable } from '../../infra/db/schema.js';
import {
  createOllamaQuestionQueue,
  createOllamaQuestionWorker,
} from '../../infra/queue/ollama-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { SECONDS_PER_MINUTE } from '../../shared/constants/time.js';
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
import {
  PLAYER_WATER_POSITION_STATE,
  UNKNOWN_POSITION,
  parsePlayerWaterPositionState,
} from '../../shared/protocol/player-water-position.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import {
  enqueueFishingPoliceConfirmation,
  type FishingPoliceQueue,
} from '../fishing-police/fishing-police-jobs.js';
import type { MessageScheduler } from '../scheduler/index.js';
import {
  createCommandResponseScheduleMemory,
  markIssuedCommandResponseSchedule,
  syncMessageSchedulerCommandResponses,
} from './command-response-schedules.js';
import { syncLocationMovementDecision } from './location-movement-decision.js';
import {
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  issueBuffsCommandOnStart,
  PERMANENT_SCHEDULE_IDS,
  schedulePermanentMessageSchedules,
} from './permanent-schedules.js';
import { delayFishingPoliceAnswer } from './police-question/fishing-police-answer-delay.js';
import { FishingPoliceAnswerService } from './police-question/fishing-police-answer-service.js';
import { FishingPoliceDeterministicAnswerService } from './police-question/fishing-police-deterministic-answer-service.js';
import { createFishingPoliceQuestionProcessor } from './police-question/fishing-police-question-processor.js';
import { ensureWaterRecovery } from './water-recovery.js';

const CALM_WEATHER_NAME = 'Штиль';

const BOAT_VALUE = 'boat';
const TEMPORARY_VALUE = 'temporary';
const SERIES_VALUE = 'series';
const FAILED_VALUE = 'failed';
const ERROR_VALUE = 'error';
const DIGGING_VALUE = 'digging';
const GATHERING_VALUE = 'gathering';

type DeciderStateContext = {
  buffsRepository: BuffsRepository;
  commandResponseScheduleMemory: ReturnType<
    typeof createCommandResponseScheduleMemory
  >;
  logger: ServiceDependencies['logger'];
  occupationSnapshotsRepository: OccupationSnapshotsRepository;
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

const shouldProjectSourceState = (
  source: SourceBuffsState,
  row: StatesTable,
  playerRow: StatesTable | undefined,
): boolean =>
  source.mode !== TEMPORARY_VALUE &&
  (!playerRow || row.changed_at > playerRow.changed_at);

const decideSchedulesFromStates = async (
  context: DeciderStateContext,
): Promise<void> => {
  const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
  const waterPositionRow = context.states.find(
    (row): boolean =>
      row.object_type === PLAYER_WATER_POSITION_STATE &&
      row.player?.toLowerCase() === targetPlayer,
  );
  const waterPosition = waterPositionRow
    ? parsePlayerWaterPositionState(waterPositionRow.state)
    : null;
  const occupation = context.occupationSnapshotsRepository.findEffectivePrimary(
    runtimeConfig.chatter.senderUsername.toLowerCase(),
    new Date(context.scheduler.nowMs()),
  );
  ensureWaterRecovery(context.scheduler, waterPosition);
  await syncMessageSchedulerCommandResponses({
    fishingContext: {
      position: waterPosition?.position ?? UNKNOWN_POSITION,
      shoreEligible:
        occupation?.occupation_name !== DIGGING_VALUE &&
        occupation?.occupation_name !== GATHERING_VALUE,
    },
    logger: context.logger,
    memory: context.commandResponseScheduleMemory,
    scheduler: context.scheduler,
    states: context.states,
    findCurrentBuffs: (): ReturnType<BuffsRepository['findAllCurrent']> =>
      context.buffsRepository.findAllCurrent(),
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

export const rebuildBuffProjections = (
  states: StatesTable[],
  repository: BuffsRepository,
): void => {
  repository.deleteLegacyConsumableSnapshots();
  const targetPlayer = `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();
  const playerRow = states.find(
    (row): boolean =>
      row.object_type === PLAYER_BUFFS_STATE &&
      row.player?.toLowerCase() === targetPlayer,
  );
  const player = parseStoredState(playerRow);
  repository.replacePlayerProjection(
    isPlayerBuffsState(player) ? player.effects : [],
  );
  const sourceEffects = new Map<string, SourceBuffsState['effects']>();
  for (const row of states) {
    if (!row.object_type.startsWith(SOURCE_BUFFS_STATE_PREFIX)) continue;
    const source = parseStoredState(row);
    if (!isSourceBuffsState(source)) continue;
    if (!shouldProjectSourceState(source, row, playerRow)) continue;
    sourceEffects.set(source.source, [
      ...(sourceEffects.get(source.source) ?? []),
      ...source.effects,
    ]);
  }
  const boatRow = states.find(
    (row): boolean =>
      row.object_type === BOAT_STATE &&
      row.player?.toLowerCase() === targetPlayer,
  );
  const boat = parseStoredState(boatRow);
  if (
    boat &&
    typeof boat === 'object' &&
    Array.isArray((boat as { effects?: unknown }).effects)
  ) {
    sourceEffects.set(
      BOAT_VALUE,
      (boat as { effects: SourceBuffsState['effects'] }).effects,
    );
  }
  for (const [source, effects] of sourceEffects)
    repository.replaceSourceProjection(source, effects);
  const event = parseStoredState(
    states.find((row): boolean => row.object_type === TWO_DAY_EVENT_STATE),
  );
  repository.replaceTwoDayEventProjection(
    isTwoDayEventState(event) && event.name === CALM_WEATHER_NAME,
  );
};

const startPermanentSchedules = async (options: {
  enqueueOutgoingMessage: (message: string) => Promise<string>;
  logger: ServiceDependencies['logger'];
  scheduler: MessageScheduler;
}): Promise<void> => {
  await issueBuffsCommandOnStart(options);
  if (!schedulePermanentMessageSchedules(options)) return;
  if (!(await issuePermanentCommandsDueOnStart(options))) return;
  options.scheduler.timed.reschedule(PERMANENT_SCHEDULE_IDS.hourlyWeather, {
    type: SERIES_VALUE,
    everySeconds: SECONDS_PER_MINUTE * SECONDS_PER_MINUTE,
    startAt: new Date(getNextHourlyWeatherRunAtMs()),
  });
};

const createStatePoller = (options: {
  automation: boolean;
  buffsRepository: BuffsRepository;
  commandResponseScheduleMemory: ReturnType<
    typeof createCommandResponseScheduleMemory
  >;
  fishingPoliceQuestionsRepository: FishingPoliceQuestionsRepository;
  logger: ServiceDependencies['logger'];
  occupationSnapshotsRepository: OccupationSnapshotsRepository;
  scheduler: MessageScheduler;
  statesRepository: StatesRepository;
}): { start(): Promise<void>; stop(): void } => {
  let polling = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const poll = async (): Promise<void> => {
    if (polling) return;
    polling = true;
    try {
      const count =
        await options.fishingPoliceQuestionsRepository.markExpiredPendingQuestionsFailed(
          new Date().toISOString(),
        );
      if (count > 0)
        options.logger.info(
          `Marked expired fishing police questions as failed: ${count}`,
        );
      const states = await options.statesRepository.findCurrentStates();
      rebuildBuffProjections(states, options.buffsRepository);
      if (options.automation) {
        await decideSchedulesFromStates({
          ...options,
          states,
        });
      }
    } finally {
      polling = false;
    }
  };
  return {
    async start(): Promise<void> {
      await poll();
      timer = setInterval((): void => {
        void poll().catch((error): void =>
          options.logger.error('Failed to poll decider states', error),
        );
      }, runtimeConfig.decider.pollIntervalMs);
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
};

const subscribeToSentMessages = (options: {
  commandResponseScheduleMemory: ReturnType<
    typeof createCommandResponseScheduleMemory
  >;
  logger: ServiceDependencies['logger'];
  queue: FishingPoliceQueue;
  questionsRepository: FishingPoliceQuestionsRepository;
  scheduler: MessageScheduler;
}): (() => void) =>
  options.scheduler.onSent((message): void => {
    if (message.originSeriesId) {
      markIssuedCommandResponseSchedule(
        options.commandResponseScheduleMemory,
        message.originSeriesId,
        options.scheduler.nowMs(),
      );
    }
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

const createFishingPoliceAnswerScheduler = (scheduler: MessageScheduler) => {
  return async (message: string): Promise<string> => {
    return scheduler.emergency.appendMessage({
      channel: runtimeConfig.chatter.channelUsername,
      message,
    });
  };
};

const attachWorkerLogging = (
  worker: ReturnType<typeof createOllamaQuestionWorker>,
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

export function createDeciderService({
  automation = true,
  commandResponseScheduleMemory = createCommandResponseScheduleMemory(),
  db,
  logger,
  scheduler,
}: ServiceDependencies & {
  // Legacy automation: permanent schedules and state-driven decisions. Police
  // answers and buff projections run in every automation mode.
  automation?: boolean;
  commandResponseScheduleMemory?: ReturnType<
    typeof createCommandResponseScheduleMemory
  >;
  scheduler: MessageScheduler;
}): {
  start(): Promise<void>;
  stop(): Promise<void>;
} {
  const questionsRepository = new FishingPoliceQuestionsRepository(db);
  const queue = createOllamaQuestionQueue();
  const enqueueOutgoingMessage = async (message: string): Promise<string> => {
    return scheduler.ordinal.appendMessage({
      channel: runtimeConfig.chatter.channelUsername,
      message,
    });
  };
  const handleJob = createFishingPoliceQuestionProcessor({
    answerService: new FishingPoliceAnswerService(),
    deterministicAnswerService: new FishingPoliceDeterministicAnswerService(),
    delayAnswer: delayFishingPoliceAnswer,
    enqueueOutgoingMessage: createFishingPoliceAnswerScheduler(scheduler),
    logger,
    ollamaQuestionQueue: queue,
    questionsRepository,
  });
  const poller = createStatePoller({
    automation,
    buffsRepository: new BuffsRepository(db),
    commandResponseScheduleMemory,
    fishingPoliceQuestionsRepository: questionsRepository,
    logger,
    occupationSnapshotsRepository: new OccupationSnapshotsRepository(db),
    scheduler,
    statesRepository: new StatesRepository(db),
  });
  const unsubscribe = subscribeToSentMessages({
    commandResponseScheduleMemory,
    logger,
    queue,
    questionsRepository,
    scheduler,
  });
  let worker: ReturnType<typeof createOllamaQuestionWorker> | null = null;
  return {
    async start(): Promise<void> {
      if (automation) {
        await startPermanentSchedules({
          enqueueOutgoingMessage,
          logger,
          scheduler,
        });
      }
      worker = createOllamaQuestionWorker(handleJob);
      attachWorkerLogging(worker, logger);
      await poller.start();
      logger.info('Decider service started', { pollIntervalMs: pollInterval });
    },
    async stop(): Promise<void> {
      poller.stop();
      unsubscribe();
      if (worker) await worker.close();
      worker = null;
      await queue.close();
    },
  };
}
