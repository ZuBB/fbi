// oxlint-disable max-lines -- command response planning is kept in one policy module
import type { StatesRepository } from '../../infra/db/index.js';
import type { CurrentBuffRow, StatesTable } from '../../infra/db/schema.js';
import { runtimeConfig, type Logger } from '../../shared/index.js';
import {
  getCommandResponseStateObjectType,
  isCommandResponseState,
  type CommandResponseState,
} from '../../shared/protocol/command-response-state.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import {
  commands as fillerCommands,
  FillerCommands,
} from '../../shared/protocol/commands/filler.js';
import {
  commands as fishingCommands,
  FishingCommands,
} from '../../shared/protocol/commands/fishing.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../shared/protocol/commands/social.js';
import {
  SHORE_POSITION,
  WATER_POSITION,
  type PlayerWaterPosition,
} from '../../shared/protocol/player-water-position.js';
import { formatLocalTimestamp } from '../../shared/utils/local-time.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import {
  calculateCommandRepeatIntervalMs,
  PERMANENT_SCHEDULE_IDS,
} from './permanent-schedules.js';

const UNCHANGED_VALUE = 'unchanged';
const REMOVE_VALUE = 'remove';
const SPECIAL_RESPONSE_COOLDOWN_MS = 300_000;
const UPSERT_VALUE = 'upsert';
const ONCE_VALUE = 'once';

const COMMAND_SPACING_MS = 2000;
const SCHEDULE_SOON_MS = 1;
const SCOUT_FILLER_THRESHOLD_MS = 30_000;

type CommandResponseScheduleRule = {
  command: CommandDefinition;
  firstRunOffsetMs?: number;
  scheduleId: string;
};

export type CommandResponseScheduleMemory = {
  issuedAtMs: Map<string, number>;
  issuedKeys: Map<string, string>;
  pendingKeys: Map<string, string>;
};

type SyncMessageSchedulerCommandResponsesOptions = {
  fishingContext?: FishingScheduleContext;
  findCurrentBuffs?: () => CurrentBuffRow[];
  logger: Logger;
  memory: CommandResponseScheduleMemory;
  nowMs?: number;
  scheduler: MessageScheduler;
  states: StatesTable[];
  statesRepository?: StatesRepository;
};

export type FishingScheduleContext = {
  position: PlayerWaterPosition;
  shoreEligible: boolean;
};

const DEFAULT_FISHING_CONTEXT: FishingScheduleContext = {
  position: WATER_POSITION,
  shoreEligible: true,
};

const rules: CommandResponseScheduleRule[] = [
  {
    command: socialCommands[SocialCommands.SCOUT],
    scheduleId: PERMANENT_SCHEDULE_IDS.continuousScout,
  },
  {
    command: fishingCommands[FishingCommands.FISHING],
    firstRunOffsetMs: COMMAND_SPACING_MS,
    scheduleId: PERMANENT_SCHEDULE_IDS.continuousFishing,
  },
];

export const createCommandResponseScheduleMemory =
  (): CommandResponseScheduleMemory => ({
    issuedAtMs: new Map(),
    issuedKeys: new Map(),
    pendingKeys: new Map(),
  });

export const markIssuedCommandResponseSchedule = (
  memory: CommandResponseScheduleMemory,
  scheduleId: string,
  issuedAtMs = Date.now(),
): void => {
  const pendingKey = memory.pendingKeys.get(scheduleId);

  if (pendingKey) {
    memory.issuedKeys.set(scheduleId, pendingKey);
    memory.issuedAtMs.set(scheduleId, issuedAtMs);
  }
};

const getTargetPlayer = (): string =>
  `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

const findCommandResponseState = (
  states: StatesTable[],
  commandId: string,
): CommandResponseState | null => {
  const objectType = getCommandResponseStateObjectType(commandId);
  const targetPlayer = getTargetPlayer();
  const row = states.find((state): boolean => {
    return (
      state.object_type === objectType &&
      state.player?.toLowerCase() === targetPlayer
    );
  });

  if (!row) {
    return null;
  }

  try {
    const parsed = JSON.parse(row.state) as unknown;

    return isCommandResponseState(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const getScheduleKey = (
  lastResponseAt: string | null,
  cooldownMs: number,
  nextAllowedAt?: string,
): string => {
  const responseKey = lastResponseAt ?? 'missing-response';
  if (nextAllowedAt) return `${responseKey}:retry:${nextAllowedAt}`;
  return cooldownMs === SPECIAL_RESPONSE_COOLDOWN_MS
    ? responseKey
    : `${responseKey}:${cooldownMs}`;
};

const getNextRunAtMs = (
  rule: CommandResponseScheduleRule,
  response: CommandResponseState | null,
  nowMs: number,
  cooldownMs: number,
): number | null => {
  const offsetMs = rule.firstRunOffsetMs ?? 0;
  if (response?.nextAllowedAt) {
    const nextAllowedAtMs = Date.parse(response.nextAllowedAt);
    if (!Number.isFinite(nextAllowedAtMs)) {
      return nowMs + SCHEDULE_SOON_MS + offsetMs;
    }
    return nextAllowedAtMs <= nowMs
      ? nowMs + SCHEDULE_SOON_MS + offsetMs
      : nextAllowedAtMs;
  }

  if (!response?.lastResponseAt) {
    return nowMs + SCHEDULE_SOON_MS + offsetMs;
  }

  const lastResponseAtMs = Date.parse(response.lastResponseAt);

  if (!Number.isFinite(lastResponseAtMs)) {
    return nowMs + SCHEDULE_SOON_MS + offsetMs;
  }

  const dueAtMs = lastResponseAtMs + cooldownMs;

  return dueAtMs <= nowMs ? nowMs + SCHEDULE_SOON_MS + offsetMs : dueAtMs;
};

const hasDurableScheduleWork = (
  scheduler: MessageScheduler,
  scheduleId: string,
): boolean =>
  scheduler.hasOutstandingSeriesWork(scheduleId) ||
  scheduler
    .inspect()
    .timed.some((entry): boolean => entry.originSeriesId === scheduleId);

type SchedulePlan =
  | { type: 'unchanged' }
  | { type: 'remove'; scheduleId: string }
  | {
      type: 'upsert';
      key: string;
      response: CommandResponseState | null;
      requiredPosition?: 'shore' | 'water';
      rule: CommandResponseScheduleRule;
      runAtMs: number;
    };

const getRequiredPosition = (
  isFishing: boolean,
  context: FishingScheduleContext,
): 'shore' | 'water' | null | undefined => {
  if (!isFishing) return undefined;
  if (context.position === WATER_POSITION) return WATER_POSITION;
  if (context.position === SHORE_POSITION && context.shoreEligible)
    return SHORE_POSITION;
  return null;
};

const getScheduleCalculation = (
  rule: CommandResponseScheduleRule,
  context: FishingScheduleContext,
  findCurrentBuffs: () => CurrentBuffRow[],
): {
  buffs: CurrentBuffRow[];
  position: PlayerWaterPosition;
  requiredPosition: 'shore' | 'water' | null | undefined;
} => {
  const isFishing = rule.command.id === FishingCommands.FISHING;
  return {
    buffs: isFishing ? findCurrentBuffs() : [],
    position: context.position,
    requiredPosition: getRequiredPosition(isFishing, context),
  };
};

const contextualizeScheduleKey = (
  responseKey: string,
  requiredPosition: 'shore' | 'water' | null | undefined,
): string =>
  requiredPosition ? `${requiredPosition}:${responseKey}` : responseKey;

const planCommandResponseSchedule = (options: {
  fishingContext: FishingScheduleContext;
  findCurrentBuffs: () => CurrentBuffRow[];
  memory: CommandResponseScheduleMemory;
  nowMs: number;
  rule: CommandResponseScheduleRule;
  scheduler: MessageScheduler;
  states: StatesTable[];
}): SchedulePlan => {
  const { buffs, position, requiredPosition } = getScheduleCalculation(
    options.rule,
    options.fishingContext,
    options.findCurrentBuffs,
  );
  if (requiredPosition === null) {
    return { type: REMOVE_VALUE, scheduleId: options.rule.scheduleId };
  }
  const response = findCommandResponseState(
    options.states,
    options.rule.command.id,
  );
  const cooldownMs = calculateCommandRepeatIntervalMs(
    options.rule.command,
    buffs,
    position,
  );
  const responseKey = getScheduleKey(
    response?.lastResponseAt ?? null,
    cooldownMs,
    response?.nextAllowedAt,
  );
  const key = contextualizeScheduleKey(responseKey, requiredPosition);
  if (
    options.memory.pendingKeys.get(options.rule.scheduleId) === key &&
    hasDurableScheduleWork(options.scheduler, options.rule.scheduleId)
  ) {
    return { type: UNCHANGED_VALUE };
  }
  if (options.memory.issuedKeys.get(options.rule.scheduleId) === key) {
    const issuedAtMs = options.memory.issuedAtMs.get(options.rule.scheduleId);
    if (issuedAtMs === undefined) return { type: UNCHANGED_VALUE };
    return {
      type: UPSERT_VALUE,
      key,
      response,
      requiredPosition: requiredPosition ?? undefined,
      rule: options.rule,
      runAtMs: Math.max(
        issuedAtMs + cooldownMs,
        options.nowMs + SCHEDULE_SOON_MS,
      ),
    };
  }
  const nextRunAtMs = getNextRunAtMs(
    options.rule,
    response,
    options.nowMs,
    cooldownMs,
  );
  if (nextRunAtMs === null) {
    return { type: REMOVE_VALUE, scheduleId: options.rule.scheduleId };
  }
  return {
    type: UPSERT_VALUE,
    key,
    response,
    requiredPosition: requiredPosition ?? undefined,
    rule: options.rule,
    runAtMs: Math.max(nextRunAtMs, options.nowMs + SCHEDULE_SOON_MS),
  };
};

const issueScoutFillerIfNeeded = async (
  plan: Extract<SchedulePlan, { type: 'upsert' }>,
  options: SyncMessageSchedulerCommandResponsesOptions,
): Promise<void> => {
  const { response, rule, runAtMs } = plan;
  if (
    rule.command.id !== SocialCommands.SCOUT ||
    !response?.nextAllowedAt ||
    response.fillerIssuedFor === response.nextAllowedAt ||
    runAtMs - (options.nowMs ?? Date.now()) > SCOUT_FILLER_THRESHOLD_MS
  ) {
    return;
  }

  const filler = withCommandSendingPolicy(
    fillerCommands[FillerCommands.FILLER],
  );
  options.scheduler.urgent.appendMessage({
    message: filler.text,
    skipCommandSending: filler.skipCommandSending,
    originOccurrenceId: `filler:scout:${response.nextAllowedAt}`,
    originSeriesId: rule.scheduleId,
  });
  if (options.statesRepository) {
    await options.statesRepository.upsertPlayerState({
      changedAt: response.lastResponseAt,
      objectType: getCommandResponseStateObjectType(SocialCommands.SCOUT),
      player: getTargetPlayer(),
      state: JSON.stringify({
        ...response,
        fillerIssuedFor: response.nextAllowedAt,
      }),
    });
  }
};

const applySchedulePlan = async (
  plan: SchedulePlan,
  options: SyncMessageSchedulerCommandResponsesOptions,
): Promise<void> => {
  if (plan.type === UNCHANGED_VALUE) return;
  if (plan.type === REMOVE_VALUE) {
    await options.scheduler.remove(plan.scheduleId);
    options.memory.pendingKeys.delete(plan.scheduleId);
    return;
  }
  const { requiredPosition, rule, runAtMs } = plan;
  const current = options.scheduler.timed
    .list()
    .find((entry): boolean => entry.id === rule.scheduleId);
  if (current && current.message.requiredPosition === requiredPosition) {
    options.scheduler.timed.reschedule(rule.scheduleId, {
      type: ONCE_VALUE,
      at: new Date(runAtMs),
    });
  } else {
    if (current) await options.scheduler.remove(rule.scheduleId);
    scheduleCommandResponse(rule, runAtMs, options.scheduler, requiredPosition);
  }
  options.memory.pendingKeys.set(rule.scheduleId, plan.key);
  await issueScoutFillerIfNeeded(plan, options);
  options.logger.info('Scheduled command response message', {
    scheduleId: rule.scheduleId,
    command: rule.command.text,
    nextRunAt: formatLocalTimestamp(new Date(runAtMs)),
  });
};

const scheduleCommandResponse = (
  rule: CommandResponseScheduleRule,
  runAtMs: number,
  scheduler: MessageScheduler,
  requiredPosition?: 'shore' | 'water',
): void => {
  const command = withCommandSendingPolicy(rule.command);
  scheduler.timed.scheduleMessage(
    {
      message: command.text,
      skipCommandSending: command.skipCommandSending,
      requiredPosition,
    },
    {
      id: rule.scheduleId,
      reviveCancelled: true,
      schedule: { type: ONCE_VALUE, at: new Date(runAtMs) },
    },
    ({ occurrenceId }): void => {
      scheduler.urgent.appendMessage({
        message: command.text,
        skipCommandSending: command.skipCommandSending,
        originOccurrenceId: occurrenceId,
        originSeriesId: rule.scheduleId,
        requiredPosition,
      });
    },
  );
};

export const syncMessageSchedulerCommandResponses = async ({
  fishingContext = DEFAULT_FISHING_CONTEXT,
  logger,
  memory,
  nowMs = Date.now(),
  scheduler,
  states,
  findCurrentBuffs = (): CurrentBuffRow[] => [],
}: SyncMessageSchedulerCommandResponsesOptions): Promise<void> => {
  const options = {
    findCurrentBuffs,
    fishingContext,
    logger,
    memory,
    nowMs,
    scheduler,
    states,
  };

  for (const rule of rules) {
    const plan = planCommandResponseSchedule({
      findCurrentBuffs,
      fishingContext,
      memory,
      nowMs,
      rule,
      scheduler,
      states,
    });

    await applySchedulePlan(plan, options);
  }
};
