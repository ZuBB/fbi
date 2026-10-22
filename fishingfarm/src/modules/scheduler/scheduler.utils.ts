import { runtimeConfig } from '../../shared/index.js';
import type {
  ResolvedMessage,
  SchedulerId,
  SchedulerMessageInput,
} from './scheduler.types.js';

export const OUTGOING_ID_PREFIX = 'out:';
export const DEFAULT_PRIORITY = 5;
export const MIN_SEND_INTERVAL_MS = 1_000;
export const DUPLICATE_INTERVAL_MS = 30_000;

export const toIso = (timeMs: number): string => new Date(timeMs).toISOString();

export const parseOutgoingId = (id: SchedulerId): number | null => {
  if (!id.startsWith(OUTGOING_ID_PREFIX)) return null;
  const value = Number(id.slice(OUTGOING_ID_PREFIX.length));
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
    playerId: input.playerId,
    executionId: input.executionId,
    expiresAt: input.expiresAt,
  };
};

export const validateDate = (date: Date, label: string): void => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error(`${label} must be a valid Date.`);
  }
};
