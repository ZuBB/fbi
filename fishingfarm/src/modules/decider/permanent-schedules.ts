import type { CurrentBuffRow } from '../../infra/db/schema.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../shared/constants/time.js';
import { type Logger } from '../../shared/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import {
  commands as fishingCommands,
  FishingCommands,
} from '../../shared/protocol/commands/fishing.js';
import {
  commands,
  OthersCommands,
} from '../../shared/protocol/commands/others.js';
import {
  commands as profileCommands,
  ProfileCommands,
} from '../../shared/protocol/commands/profile.js';
import {
  UNKNOWN_POSITION,
  type PlayerWaterPosition,
} from '../../shared/protocol/player-water-position.js';
import {
  formatLocalHourKey,
  formatLocalTimestamp,
} from '../../shared/utils/local-time.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { withCommandSendingPolicy } from './command-sending-policy.js';
import { calculateDynamicFishingCooldownMs } from './fishing-cooldown.js';

const HOURLY_SLOT_CUTOFF_MINUTE = 56;
const HOURLY_SLOT_PREVIOUS_MINUTE = 55;

const PERMANENTLY_CANCELLED_VALUE = 'permanently cancelled';

const HOURLY_COMMAND_MINUTE = 0;
const HOURLY_COMMAND_SECOND = 1;
const WEATHER_COMMAND_SECOND = 20;

export const PERMANENT_SCHEDULE_IDS = {
  hourlyWeather: 'hourly-weather',
  continuousScout: 'continuous-scout',

  // TODO: this is temporarily
  continuousFishing: 'continuous-fishing',
} as const;

type StartupPermanentCommandsOptions = {
  enqueueOutgoingMessage: (
    message: string,
    options?: { skipCommandSending?: boolean },
  ) => Promise<string | void>;
  logger: Logger;
  now?: Date;
};

export const getNextHourlyCommandRunAtMs = (now = new Date()): number => {
  const next = new Date(now);

  next.setMinutes(HOURLY_COMMAND_MINUTE, HOURLY_COMMAND_SECOND, 0);

  if (next.getTime() <= now.getTime()) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

export const getNextHourlyWeatherRunAtMs = (now = new Date()): number => {
  const next = new Date(now);

  next.setMinutes(HOURLY_COMMAND_MINUTE, WEATHER_COMMAND_SECOND, 0);

  if (next.getTime() <= now.getTime()) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

export const getInitialHourlyWeatherRunAtMs = (now = new Date()): number => {
  const next = new Date(now);
  next.setMinutes(HOURLY_COMMAND_MINUTE, WEATHER_COMMAND_SECOND, 0);

  const isCurrentHourlySlot =
    now.getMinutes() === HOURLY_COMMAND_MINUTE &&
    now.getSeconds() === WEATHER_COMMAND_SECOND;
  if (next.getTime() < now.getTime() && !isCurrentHourlySlot) {
    next.setHours(next.getHours() + 1);
  }

  return next.getTime();
};

export const shouldIssueWeatherOnStart = (now = new Date()): boolean => {
  const minute = now.getMinutes();
  const second = now.getSeconds();
  const isBeforeHourlySlot =
    minute >= HOURLY_SLOT_CUTOFF_MINUTE ||
    (minute === HOURLY_SLOT_PREVIOUS_MINUTE &&
      second >= WEATHER_COMMAND_SECOND);
  const isAtHourlySlot =
    minute === HOURLY_COMMAND_MINUTE && second <= WEATHER_COMMAND_SECOND;

  return !isBeforeHourlySlot && !isAtHourlySlot;
};

export const calculateCommandRepeatIntervalMs = (
  command: Pick<CommandDefinition, 'id' | 'text' | 'cooldownSeconds'>,
  buffs: CurrentBuffRow[] = [],
  position: PlayerWaterPosition = UNKNOWN_POSITION,
): number => {
  if (command.id === FishingCommands.FISHING) {
    return calculateDynamicFishingCooldownMs(buffs, position);
  }

  const intervalMs = command.cooldownSeconds * MILLISECONDS_PER_SECOND;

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
  logger: Logger;
}): boolean => {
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
          everySeconds: SECONDS_PER_MINUTE * SECONDS_PER_MINUTE,
          startAt: new Date(getInitialHourlyWeatherRunAtMs()),
        },
      },
      ({ occurrenceId, seriesId }): void => {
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
    if (
      error instanceof Error &&
      error.message.includes(PERMANENTLY_CANCELLED_VALUE)
    ) {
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
}: StartupPermanentCommandsOptions): Promise<boolean> => {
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

export const issueBuffsCommandOnStart = async ({
  enqueueOutgoingMessage,
  logger,
}: StartupPermanentCommandsOptions): Promise<void> => {
  const command = withCommandSendingPolicy(
    profileCommands[ProfileCommands.BUFFS_ALL],
  );
  await enqueueOutgoingMessage(command.text, {
    skipCommandSending: command.skipCommandSending,
  });
  logger.info('Issued startup buffs command');
  const boatCommand = withCommandSendingPolicy(
    fishingCommands[FishingCommands.BOAT_DETAILS],
  );
  await enqueueOutgoingMessage(boatCommand.text, {
    skipCommandSending: boatCommand.skipCommandSending,
  });
  logger.info('Issued startup boat command');
};
