import {
  MAXIMUM_CAUSE_DEPTH,
  REAUTH_REQUIRED_ERROR_NAME,
  TOKEN_REQUEST_ERROR_NAME,
} from './token-manager.constants.js';
import type { TokenRequestErrorOptions } from './token-manager.types.js';

// Twitch rejected the stored grant; only a new authorization fixes it.
export class TwitchReauthRequiredError extends Error {
  constructor(
    readonly login: string,
    readonly reason: string | null,
  ) {
    super(
      `Twitch credential for @${login} needs re-authorization${reason ? `: ${reason}` : ''}`,
    );
    this.name = REAUTH_REQUIRED_ERROR_NAME;
  }
}

// A failed call to Twitch's OAuth endpoints. Transient failures are retried
// with backoff; the others need a configuration change.
export class TwitchTokenRequestError extends Error {
  readonly status: number | undefined;
  readonly transient: boolean;
  readonly revokedRefreshToken: boolean;

  constructor(message: string, options: TokenRequestErrorOptions) {
    super(message, { cause: options.cause });
    this.name = TOKEN_REQUEST_ERROR_NAME;
    this.status = options.status;
    this.transient = options.transient;
    this.revokedRefreshToken = options.revokedRefreshToken === true;
  }
}

// The chat library wraps a failed token callback, so the cause chain is searched.
export const isReauthRequired = (error: unknown): boolean => {
  let current: unknown = error;
  for (let depth = 0; current && depth < MAXIMUM_CAUSE_DEPTH; depth += 1) {
    if (current instanceof TwitchReauthRequiredError) return true;
    current = current instanceof Error ? current.cause : undefined;
  }
  return false;
};
