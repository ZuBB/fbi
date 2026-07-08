import type { StatesTable } from '../../infra/db/schema.js';
import type { StatesRepository } from '../../infra/db/index.js';
import { formatLocalTimestamp, runtimeConfig, type LoggerInstance } from '../../shared/index.js';
import {
  getCommandResponseStateObjectType,
  isCommandResponseState,
} from '../../shared/protocol/command-response-state.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import { commands as fishingCommands, FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { commands as socialCommands, SocialCommands } from '../../shared/protocol/commands/social.js';
import { DeciderScheduler } from './decider-scheduler.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import { calculateCommandRepeatIntervalMs, PERMANENT_SCHEDULE_IDS } from './permanent-schedules.js';

const COMMAND_SPACING_MS = 2000;
const MORNING_CUTOFF_HOUR = 7;
const SCHEDULE_SOON_MS = 1;

type CommandResponseScheduleRule = {
  command: CommandDefinition;
  firstRunOffsetMs?: number;
  scheduleId: string;
};

export type CommandResponseScheduleMemory = {
  issuedKeys: Map<string, string>;
  pendingKeys: Map<string, string>;
};

type SyncCommandResponseSchedulesOptions = {
  logger: LoggerInstance;
  memory: CommandResponseScheduleMemory;
  nowMs?: number;
  scheduler: DeciderScheduler;
  states: StatesTable[];
  statesRepository: StatesRepository;
};

const rules: CommandResponseScheduleRule[] = [
  {
    command: fishingCommands[FishingCommands.FISHING],
    scheduleId: PERMANENT_SCHEDULE_IDS.temporaryRepeatFishingUntilMorning,
  },
  {
    command: socialCommands[SocialCommands.SCOUT],
    firstRunOffsetMs: COMMAND_SPACING_MS,
    scheduleId: PERMANENT_SCHEDULE_IDS.repeatExplorationUntilMorning,
  },
];

export const createCommandResponseScheduleMemory = (): CommandResponseScheduleMemory => ({
  issuedKeys: new Map(),
  pendingKeys: new Map(),
});

export const markIssuedCommandResponseSchedule = (
  memory: CommandResponseScheduleMemory,
  scheduleId: string,
) => {
  const pendingKey = memory.pendingKeys.get(scheduleId);

  if (pendingKey) {
    memory.issuedKeys.set(scheduleId, pendingKey);
  }
};

const getTargetPlayer = () => `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

const findCommandResponseState = (
  states: StatesTable[],
  commandId: string,
) => {
  const objectType = getCommandResponseStateObjectType(commandId);
  const targetPlayer = getTargetPlayer();
  const row = states.find((state) => {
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

const getScheduleKey = (lastResponseAt: string | null) => {
  return lastResponseAt ?? 'missing-response';
};

const formatNullableLocalTimestamp = (timestamp: string | null | undefined) => {
  if (!timestamp) {
    return null;
  }

  const date = new Date(timestamp);

  return Number.isFinite(date.getTime()) ? formatLocalTimestamp(date) : timestamp;
};

const getNextMorningCutoffAtMs = (nowMs: number) => {
  const cutoff = new Date(nowMs);

  cutoff.setHours(MORNING_CUTOFF_HOUR, 0, 0, 0);

  if (cutoff.getTime() <= nowMs) {
    cutoff.setDate(cutoff.getDate() + 1);
  }

  return cutoff.getTime();
};

const getNextRunAtMs = async (
  rule: CommandResponseScheduleRule,
  lastResponseAt: string | null,
  nowMs: number,
  statesRepository: StatesRepository,
) => {
  const cooldownMs = await calculateCommandRepeatIntervalMs(rule.command, statesRepository);
  const offsetMs = rule.firstRunOffsetMs ?? 0;

  if (!lastResponseAt) {
    return nowMs + SCHEDULE_SOON_MS + offsetMs;
  }

  const lastResponseAtMs = Date.parse(lastResponseAt);

  if (!Number.isFinite(lastResponseAtMs)) {
    return null;
  }

  const dueAtMs = lastResponseAtMs + cooldownMs + offsetMs;

  return dueAtMs <= nowMs ? nowMs + SCHEDULE_SOON_MS + offsetMs : dueAtMs;
};

export const syncCommandResponseSchedules = async ({
  logger,
  memory,
  nowMs = Date.now(),
  scheduler,
  states,
  statesRepository,
}: SyncCommandResponseSchedulesOptions) => {
  for (const rule of rules) {
    const responseState = findCommandResponseState(states, rule.command.id);
    const scheduleKey = getScheduleKey(responseState?.lastResponseAt ?? null);

    if (memory.issuedKeys.get(rule.scheduleId) === scheduleKey) {
      continue;
    }

    const currentSchedule = scheduler.list().find((schedule) => schedule.id === rule.scheduleId);

    if (currentSchedule && memory.pendingKeys.get(rule.scheduleId) === scheduleKey) {
      continue;
    }

    const nextRunAtMs = await getNextRunAtMs(
      rule,
      responseState?.lastResponseAt ?? null,
      nowMs,
      statesRepository,
    );

    if (nextRunAtMs === null) {
      logger.warn('Skipped command response schedule with invalid timestamp', {
        commandId: rule.command.id,
        lastResponseAt: responseState?.lastResponseAt,
      });
      continue;
    }

    if (nextRunAtMs > getNextMorningCutoffAtMs(nowMs)) {
      scheduler.cancel(rule.scheduleId);
      memory.pendingKeys.delete(rule.scheduleId);
      logger.info('Skipped command response schedule after morning cutoff', {
        commandId: rule.command.id,
        nextRunAt: formatLocalTimestamp(new Date(nextRunAtMs)),
      });
      continue;
    }

    const scheduleRunAtMs = Math.max(
      nextRunAtMs,
      scheduler.nowMs() + SCHEDULE_SOON_MS,
    );
    const schedule = scheduler.runAt(
      withCommandSendingPolicy(rule.command),
      new Date(scheduleRunAtMs),
      {
        id: rule.scheduleId,
        replace: true,
      },
    );

    memory.pendingKeys.set(rule.scheduleId, scheduleKey);

    logger.info('Scheduled command from response cooldown', {
      scheduleId: schedule.id,
      command: schedule.command,
      nextRunAt: formatLocalTimestamp(new Date(schedule.nextRunAtMs)),
      lastResponseAt: formatNullableLocalTimestamp(responseState?.lastResponseAt),
    });
  }
};
