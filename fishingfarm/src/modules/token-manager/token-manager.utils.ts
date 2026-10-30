import type { AuthCredentialRow } from '../../infra/db/schema.js';
import {
  EMPTY_BODY_VALUE,
  FIRST_RETRY_DELAY_MS,
  HTTP_BAD_REQUEST,
  HTTP_SERVER_ERROR,
  HTTP_TOO_MANY_REQUESTS,
  HTTP_UNAUTHORIZED,
  INVALID_REFRESH_TOKEN_PATTERN,
  MAXIMUM_RETRY_DELAY_MS,
  RETRY_BACKOFF_FACTOR,
} from './token-manager.constants.js';
import type { RefreshedTokens } from './token-manager.types.js';
import { TwitchTokenRequestError } from './twitch-token-errors.js';

const isString = (value: unknown): value is string => typeof value === 'string';

export const parseScopes = (credential: AuthCredentialRow | null): string[] => {
  if (!credential) return [];
  try {
    const parsed: unknown = JSON.parse(credential.scopes);
    return Array.isArray(parsed) ? parsed.filter(isString) : [];
  } catch {
    return [];
  }
};

// Twitch answers errors with `{ status, message }`; anything else is reported
// as it came.
export const readErrorMessage = async (response: Response): Promise<string> => {
  const text = await response.text().catch((): string => '');
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (isString(parsed.message)) return parsed.message;
  } catch {
    // Not JSON; the raw body is the best description available.
  }
  return text.trim() || response.statusText || EMPTY_BODY_VALUE;
};

export const toRequestError = async (
  action: string,
  response: Response,
): Promise<TwitchTokenRequestError> => {
  const message = await readErrorMessage(response);
  const { status } = response;
  return new TwitchTokenRequestError(
    `Twitch ${action} failed with HTTP ${status}: ${message}`,
    {
      status,
      transient:
        status >= HTTP_SERVER_ERROR || status === HTTP_TOO_MANY_REQUESTS,
      revokedRefreshToken:
        (status === HTTP_BAD_REQUEST || status === HTTP_UNAUTHORIZED) &&
        INVALID_REFRESH_TOKEN_PATTERN.test(message),
    },
  );
};

export const toNetworkError = (
  action: string,
  error: unknown,
): TwitchTokenRequestError =>
  error instanceof TwitchTokenRequestError
    ? error
    : new TwitchTokenRequestError(
        `Twitch ${action} request failed: ${error instanceof Error ? error.message : String(error)}`,
        { transient: true, cause: error },
      );

export const parseRefreshResponse = (payload: unknown): RefreshedTokens => {
  const body = payload as Record<string, unknown> | null;
  if (!isString(body?.access_token) || typeof body.expires_in !== 'number') {
    throw new TwitchTokenRequestError(
      'Twitch token refresh returned an unexpected body',
      { transient: true },
    );
  }
  return {
    accessToken: body.access_token,
    refreshToken: isString(body.refresh_token) ? body.refresh_token : null,
    expiresInSeconds: body.expires_in,
    scopes: Array.isArray(body.scope) ? body.scope.filter(isString) : null,
  };
};

// Transient failures back off exponentially; the others wait the longest.
export const retryDelayMs = (failures: number, transient: boolean): number =>
  transient
    ? Math.min(
        FIRST_RETRY_DELAY_MS * RETRY_BACKOFF_FACTOR ** (failures - 1),
        MAXIMUM_RETRY_DELAY_MS,
      )
    : MAXIMUM_RETRY_DELAY_MS;

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve): void => {
    setTimeout(resolve, ms);
  });
