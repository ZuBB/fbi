type RequestErrorOptions = {
  status?: number;
  transient: boolean;
  revokedRefreshToken?: boolean;
  cause?: unknown;
};

const REAUTH_REQUIRED_NAME = 'TwitchReauthRequiredError';
const TOKEN_REQUEST_NAME = 'TwitchTokenRequestError';
const MAXIMUM_CAUSE_DEPTH = 5;

// Twitch rejected the stored grant; only a new authorization fixes it.
export class TwitchReauthRequiredError extends Error {
  constructor(
    readonly login: string,
    readonly reason: string | null,
  ) {
    super(
      `Twitch credential for @${login} needs re-authorization${reason ? `: ${reason}` : ''}`,
    );
    this.name = REAUTH_REQUIRED_NAME;
  }
}

// A failed call to Twitch's OAuth endpoints. Transient failures are retried
// with backoff; the others need a configuration change.
export class TwitchTokenRequestError extends Error {
  readonly status: number | undefined;
  readonly transient: boolean;
  readonly revokedRefreshToken: boolean;

  constructor(message: string, options: RequestErrorOptions) {
    super(message, { cause: options.cause });
    this.name = TOKEN_REQUEST_NAME;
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
