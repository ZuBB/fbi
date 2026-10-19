import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../shared/constants/time.js';
import { runtimeConfig } from '../../shared/index.js';
import type {
  OrdinalPriority,
  ResolvedMessage,
  SchedulerId,
  SchedulerMessageInput,
  TimedSchedule,
} from './scheduler.types.js';

const RECONSIDERATION_HORIZON_MINUTES = 15;
const MAXIMUM_PRIORITY = 9;

const ONCE_VALUE = 'once';
const TIMED_SCHEDULE_DATE_VALUE = 'Timed schedule date';
const SERIES_START_AT_VALUE = 'Series startAt';
const SERIES_END_AT_VALUE = 'Series endAt';

export const OUTGOING_ID_PREFIX = 'out:';
export const EMERGENCY_ID_PREFIX = 'emergency:';
export const DEFAULT_PRIORITY: OrdinalPriority = 5;
export const MIN_SEND_INTERVAL_MS = 1_000;
export const DUPLICATE_INTERVAL_MS = 30_000;
export const RECONSIDERATION_HORIZON_MS =
  RECONSIDERATION_HORIZON_MINUTES *
  SECONDS_PER_MINUTE *
  MILLISECONDS_PER_SECOND;

export const toIso = (timeMs: number): string => new Date(timeMs).toISOString();

export const parseOutgoingId = (id: SchedulerId): number | null => {
  if (!id.startsWith(OUTGOING_ID_PREFIX)) return null;
  const value = Number(id.slice(OUTGOING_ID_PREFIX.length));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};

export const parseEmergencyId = (id: SchedulerId): number | null => {
  if (!id.startsWith(EMERGENCY_ID_PREFIX)) return null;
  const value = Number(id.slice(EMERGENCY_ID_PREFIX.length));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};

export const resolveMessage = (
  input: SchedulerMessageInput,
): ResolvedMessage => {
  if (typeof input === 'string') {
    return {
      channel: runtimeConfig.chatter.channelUsername,
      message: input,
      skipCommandSending: false,
    };
  }
  return {
    channel: input.channel ?? runtimeConfig.chatter.channelUsername,
    message: input.message,
    skipCommandSending: input.skipCommandSending === true,
    originOccurrenceId: input.originOccurrenceId,
    originSeriesId: input.originSeriesId,
    requiredPosition: input.requiredPosition,
    playerId: input.playerId,
    executionId: input.executionId,
    expiresAt: input.expiresAt,
  };
};

export function validatePriority(
  priority: number,
): asserts priority is OrdinalPriority {
  if (
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > MAXIMUM_PRIORITY
  ) {
    throw new Error('Ordinal priority must be an integer from 0 through 9.');
  }
}

export const validateDate = (date: Date, label: string): void => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error(`${label} must be a valid Date.`);
  }
};

export const validateSchedule = (schedule: TimedSchedule): void => {
  if (schedule.type === ONCE_VALUE)
    return validateDate(schedule.at, TIMED_SCHEDULE_DATE_VALUE);
  if (!Number.isInteger(schedule.everySeconds) || schedule.everySeconds < 1) {
    throw new Error('Series everySeconds must be an integer of at least 1.');
  }
  if (schedule.startAt) validateDate(schedule.startAt, SERIES_START_AT_VALUE);
  if (schedule.endAt) validateDate(schedule.endAt, SERIES_END_AT_VALUE);
};
