import { runtimeConfig } from '../../shared/index.js';
import type {
  ResolvedMessage,
  SchedulerId,
  SchedulerMessageInput,
} from './scheduler.types.js';

export const OUTGOING_ID_PREFIX = 'out:';
export const DEFAULT_PRIORITY = 5;
// Twitch ignores a regular account for a while once it sends more than 20
// messages in 30 s; 2 s between one account's sends keeps it at about 15.
export const MIN_SEND_INTERVAL_MS = 2_000;
export const DUPLICATE_INTERVAL_MS = 30_000;
// An ensure-mode command Twitch never confirmed is resent this long after.
export const RESEND_DELAY_MS = 1_000;
export const MAX_RESENDS = 3;
// No resend starts later than this after the first attempt, so every resend
// stays inside Twitch's 30 s duplicate window: a landed original then turns
// the resend into msg_duplicate instead of a second command.
export const RESEND_CUTOFF_MS = 25_000;
export const RESEND_WINDOW_CLOSED_REASON = 'resend window closed';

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
    notBefore: input.notBefore,
    deliveryMode: input.deliveryMode,
  };
};

export const validateDate = (date: Date, label: string): void => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error(`${label} must be a valid Date.`);
  }
};
