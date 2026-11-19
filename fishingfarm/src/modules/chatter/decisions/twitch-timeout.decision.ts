import { MILLISECONDS_PER_SECOND } from '../../../shared/constants/time.js';

type DroppedCause = { systemMessage?: unknown };

export type TimeoutPause = {
  seconds: number;
  // True when the notice named no seconds.
  fallback: boolean;
  until: Date;
};

// 'You are timed out for 287 more seconds.'
const TIMED_OUT_PATTERN = /timed out for (\d+) more seconds?/iu;
// When the notice names no seconds, hold the player about as long as the
// shortest game mute.
const FALLBACK_TIMEOUT_SECONDS = 60;
// Twitch counts in whole seconds, so its end can come a little after N.
const TIMEOUT_END_MARGIN_MS = 1_000;

export const readTimedOutSeconds = (text: string): number | null => {
  const raw = text.match(TIMED_OUT_PATTERN)?.[1];
  if (raw === undefined) return null;

  const seconds = Number(raw);
  return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : null;
};

// How long a timed-out player waits: the seconds Twitch names, and a moment.
export const toTimeoutPause = (notice: string, nowMs: number): TimeoutPause => {
  const parsed = readTimedOutSeconds(notice);
  const seconds = parsed ?? FALLBACK_TIMEOUT_SECONDS;
  return {
    seconds,
    fallback: parsed === null,
    until: new Date(
      nowMs + seconds * MILLISECONDS_PER_SECOND + TIMEOUT_END_MARGIN_MS,
    ),
  };
};

// tmi rejects say() with Twitch's notice as the cause; its text, such as how
// long a timeout lasts, is kept with the error.
export const describeSendError = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);

  const systemMessage = (error.cause as DroppedCause | null | undefined)
    ?.systemMessage;
  return typeof systemMessage === 'string' && systemMessage.length > 0
    ? `${error.message} (${systemMessage})`
    : error.message;
};
