import { formatLocalHourKey, formatLocalTimestamp, type LoggerInstance } from '../../shared/index.js';
import type { StatesRepository } from '../../infra/db/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import { commands as fishingCommands, FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { commands, OthersCommands } from '../../shared/protocol/commands/others.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import { DeciderScheduler, duration } from './decider-scheduler.js';

const HOURLY_COMMAND_MINUTE = 0;
const HOURLY_COMMAND_SECOND = 1;
const WEATHER_COMMAND_SECOND = 20;
const TEMPORARY_FISHING_COMMAND_COOLDOWN_MS = 1000 * (2 * 60 + 55);

export const PERMANENT_SCHEDULE_IDS = {
  hourlyWeather: 'hourly-weather',
  temporaryRepeatFishingUntilMorning: 'temporary-repeat-fishing-until-morning',
  repeatExplorationUntilMorning: 'repeat-exploration-until-morning',
} as const;

type PermanentSchedulesOptions = {
  scheduler: DeciderScheduler;
  logger: LoggerInstance;
  statesRepository: StatesRepository;
};

type StartupPermanentCommandsOptions = {
  enqueueOutgoingMessage: (
    message: string,
    options?: { skipCommandSending?: boolean },
  ) => Promise<void>;
  logger: LoggerInstance;
  now?: Date;
};

export const getNextHourlyCommandRunAtMs = (now = new Date()) => {
  const next = new Date(now);

  next.setMinutes(HOURLY_COMMAND_MINUTE, HOURLY_COMMAND_SECOND, 0);

  if (next.getTime() <= now.getTime()) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

export const getNextHourlyWeatherRunAtMs = (now = new Date()) => {
  const next = new Date(now);

  next.setMinutes(HOURLY_COMMAND_MINUTE, WEATHER_COMMAND_SECOND, 0);

  if (next.getTime() <= now.getTime()) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

const shouldIssueWeatherOnStart = (now = new Date()) => {
  return now.getMinutes() === HOURLY_COMMAND_MINUTE && now.getSeconds() >= WEATHER_COMMAND_SECOND;
};

const getCommandCooldownModifier = async (
  command: Pick<CommandDefinition, 'text' | 'cooldownMs'>,
  _statesRepository: StatesRepository,
) => {
  if (command.text === fishingCommands[FishingCommands.FISHING].text) {
    // Temporary adhoc override until cooldown state is read from persisted bot responses.
    return TEMPORARY_FISHING_COMMAND_COOLDOWN_MS / command.cooldownMs;
  }

  return 1;
};

export const calculateCommandRepeatIntervalMs = async (
  command: Pick<CommandDefinition, 'text' | 'cooldownMs'>,
  statesRepository: StatesRepository,
) => {
  const modifier = await getCommandCooldownModifier(command, statesRepository);
  const intervalMs = command.cooldownMs * modifier;

  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error(`Invalid repeat interval for command ${command.text}`);
  }

  return Math.floor(intervalMs);
};

export const schedulePermanentSchedules = async ({
  scheduler,
  logger,
  statesRepository: _statesRepository,
}: PermanentSchedulesOptions) => {
  const schedule = scheduler.repeatEvery(
    withCommandSendingPolicy(commands[OthersCommands.WEATHER]),
    duration.hours(1),
    {
      id: PERMANENT_SCHEDULE_IDS.hourlyWeather,
      replace: true,
      startAt: new Date(getNextHourlyWeatherRunAtMs()),
    },
  );

  logger.info('Scheduled hourly weather command', {
    scheduleId: schedule.id,
    nextRunAt: formatLocalTimestamp(new Date(schedule.nextRunAtMs)),
  });
};

export const issuePermanentCommandsDueOnStart = async ({
  enqueueOutgoingMessage,
  logger,
  now = new Date(),
}: StartupPermanentCommandsOptions) => {
  if (!shouldIssueWeatherOnStart(now)) {
    return;
  }

  const hourKey = formatLocalHourKey(now);

  const command = withCommandSendingPolicy(commands[OthersCommands.WEATHER]);

  await enqueueOutgoingMessage(command.text, {
    skipCommandSending: command.skipCommandSending,
  });

  logger.info('Issued hourly weather command', {
    command: commands[OthersCommands.WEATHER].text,
    hour: hourKey,
  });
};
