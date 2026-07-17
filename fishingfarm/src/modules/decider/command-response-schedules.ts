import type { CurrentBuffRow, StatesTable } from '../../infra/db/schema.js';
import type { StatesRepository } from '../../infra/db/index.js';
import { formatLocalTimestamp, runtimeConfig, type LoggerInstance } from '../../shared/index.js';
import {
  getCommandResponseStateObjectType,
  isCommandResponseState,
  type CommandResponseState,
} from '../../shared/protocol/command-response-state.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import { commands as fishingCommands, FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { commands as socialCommands, SocialCommands } from '../../shared/protocol/commands/social.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import { calculateCommandRepeatIntervalMs, PERMANENT_SCHEDULE_IDS } from './permanent-schedules.js';
import type { MessageScheduler } from '../scheduler/index.js';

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

type SyncMessageSchedulerCommandResponsesOptions = {
  logger: LoggerInstance;
  memory: CommandResponseScheduleMemory;
  nowMs?: number;
  scheduler: MessageScheduler;
  states: StatesTable[];
  buffs?: CurrentBuffRow[];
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
): void => {
  const pendingKey = memory.pendingKeys.get(scheduleId);

  if (pendingKey) {
    memory.issuedKeys.set(scheduleId, pendingKey);
  }
};

const getTargetPlayer = (): string => `@${runtimeConfig.chatter.senderUsername}`.toLowerCase();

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

const getScheduleKey = (lastResponseAt: string | null, cooldownMs: number): string => {
  const responseKey = lastResponseAt ?? 'missing-response';
  return cooldownMs === 300_000 ? responseKey : `${responseKey}:${cooldownMs}`;
};

const getNextMorningCutoffAtMs = (nowMs: number): number => {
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
  cooldownMs: number,
): Promise<number | null> => {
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

// oxlint-disable-next-line complexity
export const syncMessageSchedulerCommandResponses = async ({
  logger,
  memory,
  nowMs = Date.now(),
  scheduler,
  states,
  buffs = [],
}: SyncMessageSchedulerCommandResponsesOptions): Promise<void> => {
  for (const rule of rules) {
    const responseState = findCommandResponseState(states, rule.command.id);
    const cooldownMs = calculateCommandRepeatIntervalMs(rule.command, buffs);
    const scheduleKey = getScheduleKey(responseState?.lastResponseAt ?? null, cooldownMs);
    if (memory.issuedKeys.get(rule.scheduleId) === scheduleKey) continue;
    if (memory.pendingKeys.get(rule.scheduleId) === scheduleKey) continue;

    const nextRunAtMs = await getNextRunAtMs(
      rule,
      responseState?.lastResponseAt ?? null,
      nowMs,
      cooldownMs,
    );
    if (nextRunAtMs === null || nextRunAtMs > getNextMorningCutoffAtMs(nowMs)) {
      await scheduler.remove(rule.scheduleId);
      memory.pendingKeys.delete(rule.scheduleId);
      continue;
    }

    const runAtMs = Math.max(nextRunAtMs, nowMs + SCHEDULE_SOON_MS);
    const current = scheduler.timed.list().find((entry): boolean => entry.id === rule.scheduleId);
    if (current) {
      scheduler.timed.reschedule(rule.scheduleId, { type: 'once', at: new Date(runAtMs) });
    } else {
      const command = withCommandSendingPolicy(rule.command);
      scheduler.timed.scheduleMessage(
        { message: command.text, skipCommandSending: command.skipCommandSending },
        { id: rule.scheduleId, schedule: { type: 'once', at: new Date(runAtMs) } },
        ({ occurrenceId }): void => {
          scheduler.urgent.appendMessage({
            message: command.text,
            skipCommandSending: command.skipCommandSending,
            originOccurrenceId: occurrenceId,
            originSeriesId: rule.scheduleId,
          });
        },
      );
    }
    memory.pendingKeys.set(rule.scheduleId, scheduleKey);
    logger.info('Scheduled command response message', {
      scheduleId: rule.scheduleId,
      command: rule.command.text,
      nextRunAt: formatLocalTimestamp(new Date(runAtMs)),
    });
  }
};
