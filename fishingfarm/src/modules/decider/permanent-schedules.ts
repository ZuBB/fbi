import {
  formatLocalHourKey,
  formatLocalTimestamp,
  runtimeConfig,
  type LoggerInstance,
} from '../../shared/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import { commands, OthersCommands } from '../../shared/protocol/commands/others.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import type { MessageScheduler } from '../scheduler/index.js';

const HOURLY_COMMAND_MINUTE = 0;
const HOURLY_COMMAND_SECOND = 1;
const WEATHER_COMMAND_SECOND = 20;

export const PERMANENT_SCHEDULE_IDS = {
  hourlyWeather: 'hourly-weather',
  temporaryRepeatFishingUntilMorning: 'temporary-repeat-fishing-until-morning',
  repeatExplorationUntilMorning: 'repeat-exploration-until-morning',
} as const;

type StartupPermanentCommandsOptions = {
  enqueueOutgoingMessage: (
    message: string,
    options?: { skipCommandSending?: boolean },
  ) => Promise<string | void>;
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

export const getInitialHourlyWeatherRunAtMs = (now = new Date()) => {
  const next = new Date(now);
  next.setMinutes(HOURLY_COMMAND_MINUTE, WEATHER_COMMAND_SECOND, 0);

  const isCurrentHourlySlot = now.getMinutes() === HOURLY_COMMAND_MINUTE &&
    now.getSeconds() === WEATHER_COMMAND_SECOND;
  if (next.getTime() < now.getTime() && !isCurrentHourlySlot) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

export const shouldIssueWeatherOnStart = (now = new Date()) => {
  const minute = now.getMinutes();
  const second = now.getSeconds();
  const isBeforeHourlySlot = minute >= 56 || (
    minute === 55 && second >= WEATHER_COMMAND_SECOND
  );
  const isAtHourlySlot = minute === HOURLY_COMMAND_MINUTE && second <= WEATHER_COMMAND_SECOND;

  return !isBeforeHourlySlot && !isAtHourlySlot;
};

/**
 * TODO: Restore a StatesRepository dependency when bot-response cooldown state is persisted.
 *
 * The intended precedence is:
 *   environment override -> persisted bot cooldown -> command definition default
 *
 * Do not replace the command default with a runtime-config default: keeping the fallback in the
 * command definition avoids two competing sources of truth. Until persisted cooldowns exist, the
 * repository parameter is deliberately omitted rather than accepted and left unused.
 */
export const calculateCommandRepeatIntervalMs = (
  command: Pick<CommandDefinition, 'text' | 'cooldownMs'>,
  overrideMs = runtimeConfig.decider.fishingCommandRepeatIntervalMs,
) => {
  const intervalMs = overrideMs ?? command.cooldownMs;

  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error(`Invalid repeat interval for command ${command.text}`);
  }

  return Math.floor(intervalMs);
};

export const schedulePermanentMessageSchedules = ({
  scheduler,
  logger,
}: {
  scheduler: MessageScheduler;
  logger: LoggerInstance;
}) => {
  const command = withCommandSendingPolicy(commands[OthersCommands.WEATHER]);
  try {
    const schedule = scheduler.timed.scheduleMessage(
      {
        message: command.text,
        skipCommandSending: command.skipCommandSending,
      },
      {
        id: PERMANENT_SCHEDULE_IDS.hourlyWeather,
        schedule: {
          type: 'series',
          everySeconds: 60 * 60,
          startAt: new Date(getInitialHourlyWeatherRunAtMs()),
        },
      },
      ({ occurrenceId, seriesId }) => {
        scheduler.urgent.appendMessage({
          message: command.text,
          skipCommandSending: command.skipCommandSending,
          originOccurrenceId: occurrenceId,
          originSeriesId: seriesId,
        });
      },
    );

    logger.info('Scheduled hourly weather message', {
      scheduleId: schedule.id,
      nextRunAt: formatLocalTimestamp(schedule.nextAt),
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('permanently cancelled')) {
      logger.info('Skipped permanently cancelled hourly weather series');
      return false;
    }
    throw error;
  }
};

export const issuePermanentCommandsDueOnStart = async ({
  enqueueOutgoingMessage,
  logger,
  now = new Date(),
}: StartupPermanentCommandsOptions) => {
  if (!shouldIssueWeatherOnStart(now)) {
    return false;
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
  return true;
};
