import { CommandTimeoutError, ConnectionClosedError } from '@tmi.js/chat';

export const shouldRecoverAfterSendFailure = (
  error: unknown,
  consecutiveTimeouts: number,
  lastActivityAt: number | undefined,
  now: number,
  keepaliveWindowMs: number,
): boolean => error instanceof ConnectionClosedError
  || (error instanceof CommandTimeoutError
    && (consecutiveTimeouts >= 2
      || lastActivityAt === undefined
      || now - lastActivityAt > keepaliveWindowMs));
