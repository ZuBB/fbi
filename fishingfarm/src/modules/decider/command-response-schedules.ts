import type { CurrentBuffRow, StatesTable } from '../../infra/db/schema.js';
import { runtimeConfig, type Logger } from '../../shared/index.js';
import { formatLocalTimestamp } from '../../shared/utils/local-time.js'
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

const UNCHANGED_VALUE = 'unchanged';
const REMOVE_VALUE = 'remove';
const SPECIAL_RESPONSE_COOLDOWN_MS = 300_000;
const UPSERT_VALUE = 'upsert';
const ONCE_VALUE = 'once';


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
  logger: Logger;
  memory: CommandResponseScheduleMemory;
  nowMs?: number;
  scheduler: MessageScheduler;
  states: StatesTable[];
  buffs?: CurrentBuffRow[];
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
  return cooldownMs === SPECIAL_RESPONSE_COOLDOWN_MS ? responseKey : `${responseKey}:${cooldownMs}`;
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

type SchedulePlan =
  | { type: 'unchanged' }
  | { type: 'remove'; scheduleId: string }
  | { type: 'upsert'; key: string; rule: CommandResponseScheduleRule; runAtMs: number };

const planCommandResponseSchedule = async (options: {
  buffs: CurrentBuffRow[];
  memory: CommandResponseScheduleMemory;
  nowMs: number;
  rule: CommandResponseScheduleRule;
  states: StatesTable[];
}): Promise<SchedulePlan> => {
  const response = findCommandResponseState(options.states, options.rule.command.id);
  const cooldownMs = calculateCommandRepeatIntervalMs(options.rule.command, options.buffs);
  const key = getScheduleKey(response?.lastResponseAt ?? null, cooldownMs);
  if (options.memory.issuedKeys.get(options.rule.scheduleId) === key) return { type: UNCHANGED_VALUE };
  if (options.memory.pendingKeys.get(options.rule.scheduleId) === key) return { type: UNCHANGED_VALUE };
  const nextRunAtMs = await getNextRunAtMs(
    options.rule, response?.lastResponseAt ?? null, options.nowMs, cooldownMs,
  );
  if (nextRunAtMs === null || nextRunAtMs > getNextMorningCutoffAtMs(options.nowMs)) {
    return { type: REMOVE_VALUE, scheduleId: options.rule.scheduleId };
  }
  return {
    type: UPSERT_VALUE, key, rule: options.rule,
    runAtMs: Math.max(nextRunAtMs, options.nowMs + SCHEDULE_SOON_MS),
  };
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
  const { rule, runAtMs } = plan;
  const current = options.scheduler.timed.list().find((entry): boolean => entry.id === rule.scheduleId);
  if (current) {
    options.scheduler.timed.reschedule(rule.scheduleId, { type: ONCE_VALUE, at: new Date(runAtMs) });
  } else {
    scheduleCommandResponse(rule, runAtMs, options.scheduler);
  }
  options.memory.pendingKeys.set(rule.scheduleId, plan.key);
  options.logger.info('Scheduled command response message', {
    scheduleId: rule.scheduleId, command: rule.command.text,
    nextRunAt: formatLocalTimestamp(new Date(runAtMs)),
  });
};

const scheduleCommandResponse = (
  rule: CommandResponseScheduleRule,
  runAtMs: number,
  scheduler: MessageScheduler,
): void => {
  const command = withCommandSendingPolicy(rule.command);
  scheduler.timed.scheduleMessage(
    { message: command.text, skipCommandSending: command.skipCommandSending },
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
      });
    },
  );
};

export const syncMessageSchedulerCommandResponses = async ({
  logger,
  memory,
  nowMs = Date.now(),
  scheduler,
  states,
  buffs = [],
}: SyncMessageSchedulerCommandResponsesOptions): Promise<void> => {
  const options = { logger, memory, nowMs, scheduler, states, buffs };
  for (const rule of rules) {
    const plan = await planCommandResponseSchedule({ buffs, memory, nowMs, rule, states });
    await applySchedulePlan(plan, options);
  }
};
