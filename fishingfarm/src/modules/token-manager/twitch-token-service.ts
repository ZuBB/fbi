// oxlint-disable max-lines -- refresh, validation, and backoff share one owner per account
import type { Logger } from '@logtape/logtape';

import type { AuthCredentialsRepository } from '../../infra/db/index.js';
import type { AuthCredentialRow } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  MILLISECONDS_PER_MINUTE,
  MILLISECONDS_PER_SECOND,
} from '../../shared/constants/time.js';
import { getAppLogger } from '../../shared/services/logger.js';
import {
  TwitchReauthRequiredError,
  TwitchTokenRequestError,
} from './twitch-token-errors.js';

export type TwitchAccount = { login: string; userId: string };
export type TwitchClientCredentials = {
  clientId: string;
  clientSecret: string;
};

type TwitchTokenServiceOptions = {
  account: TwitchAccount;
  client?: TwitchClientCredentials;
  initialRefreshToken?: string;
  repository: AuthCredentialsRepository;
  logger?: Logger;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
};

type RefreshedTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  scopes: string[] | null;
};

type ValidationResponse = { user_id?: string; expires_in?: number };

const TOKEN_MANAGER_VALUE = 'token-manager';
const NEEDS_REAUTH_STATUS = 'needs_reauth';
const POST_METHOD = 'POST';
const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const TWITCH_VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate';
const REQUEST_TIMEOUT_MS = 10_000;
const FIRST_RETRY_DELAY_MS = 30_000;
const MAXIMUM_RETRY_DELAY_MINUTES = 15;
const MAXIMUM_RETRY_DELAY_MS =
  MAXIMUM_RETRY_DELAY_MINUTES * MILLISECONDS_PER_MINUTE;
const RETRY_BACKOFF_FACTOR = 2;
const EMPTY_BODY_VALUE = 'no response body';
const VALIDATION_ACTION = 'validation';
const REFRESH_ACTION = 'token refresh';
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const INVALID_REFRESH_TOKEN_PATTERN = /invalid refresh token/iu;

const parseScopes = (credential: AuthCredentialRow | null): string[] => {
  if (!credential) return [];
  try {
    const parsed: unknown = JSON.parse(credential.scopes);
    return Array.isArray(parsed)
      ? parsed.filter((scope): scope is string => typeof scope === 'string')
      : [];
  } catch {
    return [];
  }
};

const readErrorMessage = async (response: Response): Promise<string> => {
  const text = await response.text().catch((): string => '');
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === 'string') return parsed.message;
  } catch {
    // Not JSON; the raw body is the best description available.
  }
  return text.trim() || response.statusText || EMPTY_BODY_VALUE;
};

const toRequestError = async (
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

const toNetworkError = (
  action: string,
  error: unknown,
): TwitchTokenRequestError =>
  error instanceof TwitchTokenRequestError
    ? error
    : new TwitchTokenRequestError(
        `Twitch ${action} request failed: ${error instanceof Error ? error.message : String(error)}`,
        { transient: true, cause: error },
      );

const parseRefreshResponse = (payload: unknown): RefreshedTokens => {
  const body = payload as Record<string, unknown> | null;
  if (
    typeof body?.access_token !== 'string' ||
    typeof body.expires_in !== 'number'
  ) {
    throw new TwitchTokenRequestError(
      'Twitch token refresh returned an unexpected body',
      { transient: true },
    );
  }
  return {
    accessToken: body.access_token,
    refreshToken:
      typeof body.refresh_token === 'string' ? body.refresh_token : null,
    expiresInSeconds: body.expires_in,
    scopes: Array.isArray(body.scope)
      ? body.scope.filter((scope): scope is string => typeof scope === 'string')
      : null,
  };
};

const retryDelayMs = (failures: number, transient: boolean): number =>
  transient
    ? Math.min(
        FIRST_RETRY_DELAY_MS * RETRY_BACKOFF_FACTOR ** (failures - 1),
        MAXIMUM_RETRY_DELAY_MS,
      )
    : MAXIMUM_RETRY_DELAY_MS;

// The only code that refreshes one account's Twitch token. Concurrent callers
// share one request, and failed requests back off instead of retrying hot.
export class TwitchTokenService {
  private readonly logger: Logger;
  private readonly fetch: NonNullable<TwitchTokenServiceOptions['fetch']>;
  private readonly now: () => number;
  private inFlight: Promise<AuthCredentialRow> | null = null;
  private failures = 0;
  private retryAt = 0;
  private lastFailure: TwitchTokenRequestError | null = null;

  constructor(private readonly options: TwitchTokenServiceOptions) {
    this.logger = options.logger ?? getAppLogger(TOKEN_MANAGER_VALUE);
    this.fetch = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? Date.now;
  }

  get account(): TwitchAccount {
    return this.options.account;
  }

  getCredential(): Promise<AuthCredentialRow | null> {
    return this.options.repository.findCredential({
      provider: runtimeConfig.tokenManager.provider,
      purpose: runtimeConfig.tokenManager.purpose,
      userId: this.options.account.userId,
    });
  }

  // `force` refreshes even when the stored expiry looks fine, for example after
  // Twitch refused the access token.
  ensureFreshCredential(
    options: { force?: boolean } = {},
  ): Promise<AuthCredentialRow> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.resolveCredential(options.force === true).finally(
      (): void => {
        this.inFlight = null;
      },
    );
    return this.inFlight;
  }

  // Twitch asks apps to validate tokens at startup and hourly; this is how a
  // revoked grant is noticed before the next refresh.
  async validate(): Promise<void> {
    const credential = await this.ensureFreshCredential();
    const response = await this.request(
      TWITCH_VALIDATE_URL,
      VALIDATION_ACTION,
      {
        headers: { Authorization: `OAuth ${credential.access_token}` },
      },
    );
    if (response.status === HTTP_UNAUTHORIZED) {
      this.logger.warn(
        `Twitch rejected the access token for @${this.account.login}; refreshing it`,
      );
      await this.ensureFreshCredential({ force: true });
      return;
    }
    if (!response.ok) throw await toRequestError(VALIDATION_ACTION, response);
    const body = (await response.json()) as ValidationResponse;
    if (body.user_id !== this.account.userId) {
      this.logger.warn(
        `Twitch token for @${this.account.login} belongs to user ${String(body.user_id)}`,
      );
    }
    this.options.repository.markValidated(
      credential.id,
      new Date(this.now()).toISOString(),
    );
  }

  // For failures Twitch reports elsewhere, such as IRC login, that a fresh
  // token did not fix.
  async markNeedsReauth(reason: string): Promise<void> {
    const credential = await this.getCredential();
    if (!credential) return;
    this.options.repository.markNeedsReauth(
      credential.id,
      credential.refresh_token,
      reason,
    );
    this.logReauthRequired(reason);
  }

  private async resolveCredential(force: boolean): Promise<AuthCredentialRow> {
    const credential = await this.getCredential();
    if (!credential) return this.importInitialRefreshToken();
    if (credential.status === NEEDS_REAUTH_STATUS) {
      throw new TwitchReauthRequiredError(
        this.account.login,
        credential.last_error,
      );
    }
    if (!force && !this.isExpiring(credential)) return credential;
    // A forced refresh must not quietly hand back the token that just failed.
    const fallback = force ? null : credential;
    if (this.now() < this.retryAt) return this.whileBackingOff(fallback);
    try {
      return await this.refresh(credential);
    } catch (error) {
      if (error instanceof TwitchTokenRequestError) {
        return this.whileBackingOff(fallback);
      }
      throw error;
    }
  }

  private async importInitialRefreshToken(): Promise<AuthCredentialRow> {
    const refreshToken =
      this.options.initialRefreshToken ??
      runtimeConfig.tokenManager.initialRefreshToken;
    if (!refreshToken) {
      throw new TwitchReauthRequiredError(
        this.account.login,
        'no stored credential',
      );
    }
    if (this.now() < this.retryAt) return this.whileBackingOff(null);
    this.logger.info(
      `Importing the initial Twitch refresh token for @${this.account.login}`,
    );
    const tokens = await this.requestTokens(refreshToken, null);
    await this.options.repository.upsertCredential({
      provider: runtimeConfig.tokenManager.provider,
      purpose: runtimeConfig.tokenManager.purpose,
      username: this.account.login,
      user_id: this.account.userId,
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken ?? refreshToken,
      expires_at: this.expiresAt(tokens),
      scopes: JSON.stringify(tokens.scopes ?? []),
    });
    return this.requireCredential();
  }

  private async refresh(
    credential: AuthCredentialRow,
  ): Promise<AuthCredentialRow> {
    const tokens = await this.requestTokens(
      credential.refresh_token,
      credential,
    );
    const stored = this.options.repository.replaceTokens({
      id: credential.id,
      previousRefreshToken: credential.refresh_token,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? credential.refresh_token,
      expiresAt: this.expiresAt(tokens),
      scopes: JSON.stringify(tokens.scopes ?? parseScopes(credential)),
    });
    if (!stored) {
      this.logger.info(
        `Twitch credential for @${this.account.login} changed during refresh; keeping the stored one`,
      );
    }
    return this.requireCredential();
  }

  // Calls the token endpoint and turns every failure into backoff or a
  // re-auth state.
  private async requestTokens(
    refreshToken: string,
    credential: AuthCredentialRow | null,
  ): Promise<RefreshedTokens> {
    try {
      const tokens = await this.postRefresh(refreshToken);
      this.clearBackoff();
      this.logRefreshed(tokens, refreshToken);
      return tokens;
    } catch (error) {
      throw this.recordFailure(toNetworkError(REFRESH_ACTION, error), {
        credential,
        refreshToken,
      });
    }
  }

  private async postRefresh(refreshToken: string): Promise<RefreshedTokens> {
    const client = this.options.client ?? {
      clientId: runtimeConfig.tokenManager.clientId,
      clientSecret: runtimeConfig.tokenManager.clientSecret,
    };
    if (!client.clientId || !client.clientSecret) {
      throw new TwitchTokenRequestError(
        'TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are required',
        { transient: false },
      );
    }
    const response = await this.request(TWITCH_TOKEN_URL, REFRESH_ACTION, {
      method: POST_METHOD,
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: client.clientId,
        client_secret: client.clientSecret,
      }),
    });
    if (!response.ok) throw await toRequestError(REFRESH_ACTION, response);
    return parseRefreshResponse(await response.json());
  }

  private async request(
    url: string,
    action: string,
    init: RequestInit,
  ): Promise<Response> {
    try {
      return await this.fetch(url, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw toNetworkError(action, error);
    }
  }

  private recordFailure(
    error: TwitchTokenRequestError,
    context: { credential: AuthCredentialRow | null; refreshToken: string },
  ): Error {
    if (error.revokedRefreshToken) {
      if (context.credential) {
        this.options.repository.markNeedsReauth(
          context.credential.id,
          context.refreshToken,
          error.message,
        );
      }
      this.logReauthRequired(error.message);
      return new TwitchReauthRequiredError(this.account.login, error.message);
    }
    this.failures += 1;
    this.lastFailure = error;
    const delayMs = retryDelayMs(this.failures, error.transient);
    this.retryAt = this.now() + delayMs;
    this.logger.warn(
      `${error.message}; next attempt for @${this.account.login} in ${Math.round(delayMs / MILLISECONDS_PER_SECOND)}s`,
    );
    return error;
  }

  // A token that has not expired yet is still usable while refreshes back off.
  private whileBackingOff(
    credential: AuthCredentialRow | null,
  ): AuthCredentialRow {
    if (credential && Date.parse(credential.expires_at) > this.now()) {
      return credential;
    }
    throw (
      this.lastFailure ??
      new TwitchTokenRequestError('Twitch token refresh is backing off', {
        transient: true,
      })
    );
  }

  private clearBackoff(): void {
    this.failures = 0;
    this.retryAt = 0;
    this.lastFailure = null;
  }

  private isExpiring(credential: AuthCredentialRow): boolean {
    const expiresAt = Date.parse(credential.expires_at);
    return (
      Number.isNaN(expiresAt) ||
      expiresAt <= this.now() + runtimeConfig.tokenManager.refreshSkewMs
    );
  }

  private expiresAt(tokens: RefreshedTokens): string {
    return new Date(
      this.now() + tokens.expiresInSeconds * MILLISECONDS_PER_SECOND,
    ).toISOString();
  }

  private async requireCredential(): Promise<AuthCredentialRow> {
    const credential = await this.getCredential();
    if (!credential) {
      throw new Error('Twitch credential was not available after refresh');
    }
    return credential;
  }

  private logRefreshed(tokens: RefreshedTokens, refreshToken: string): void {
    const rotated =
      tokens.refreshToken !== null && tokens.refreshToken !== refreshToken;
    this.logger.info(`Refreshed the Twitch token for @${this.account.login}`, {
      expiresInSeconds: tokens.expiresInSeconds,
      scopes: tokens.scopes,
      refreshTokenRotated: rotated,
    });
  }

  private logReauthRequired(reason: string): void {
    this.logger.error(
      `Twitch credential for @${this.account.login} needs re-authorization: ${reason}`,
    );
  }
}
