import { CommandTimeoutError, ConnectionClosedError } from '@tmi.js/chat';

const TIMEOUTS_BEFORE_RESTART = 2;

export const shouldRecoverAfterSendFailure = (
  error: unknown,
  consecutiveTimeouts: number,
  lastActivityAt: number | undefined,
  now: number,
  keepaliveWindowMs: number,
): boolean =>
  error instanceof ConnectionClosedError ||
  (error instanceof CommandTimeoutError &&
    (consecutiveTimeouts >= TIMEOUTS_BEFORE_RESTART ||
      lastActivityAt === undefined ||
      now - lastActivityAt > keepaliveWindowMs));
