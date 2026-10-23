// oxlint-disable max-lines -- refresh, validation, and backoff share one owner per account
import type { Logger } from '@logtape/logtape';

import type { AuthCredentialRow } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import { getAppLogger } from '../../shared/services/logger.js';
import {
  HTTP_UNAUTHORIZED,
  NEEDS_REAUTH_STATUS,
  POST_METHOD,
  REFRESH_ACTION,
  REFRESH_TOKEN_GRANT_TYPE,
  REQUEST_TIMEOUT_MS,
  TOKEN_MANAGER_LOGGER_SCOPE,
  TWITCH_TOKEN_URL,
  TWITCH_VALIDATE_URL,
  VALIDATION_ACTION,
} from './token-manager.constants.js';
import type {
  FetchLike,
  RefreshedTokens,
  TokenValidationResponse,
  TwitchAccount,
  TwitchTokenServiceOptions,
} from './token-manager.types.js';
import {
  parseRefreshResponse,
  parseScopes,
  retryDelayMs,
  toNetworkError,
  toRequestError,
} from './token-manager.utils.js';
import {
  TwitchReauthRequiredError,
  TwitchTokenRequestError,
} from './twitch-token-errors.js';

// The only code that refreshes one account's Twitch token. Concurrent callers
// share one request, and failed requests back off instead of retrying hot.
export class TwitchTokenService {
  private readonly logger: Logger;
  private readonly fetch: FetchLike;
  private readonly now: () => number;
  private inFlight: Promise<AuthCredentialRow> | null = null;
  private failures = 0;
  private retryAt = 0;
  private lastFailure: TwitchTokenRequestError | null = null;

  constructor(private readonly options: TwitchTokenServiceOptions) {
    this.logger = options.logger ?? getAppLogger(TOKEN_MANAGER_LOGGER_SCOPE);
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
    const body = (await response.json()) as Partial<TokenValidationResponse>;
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
    if (!credential) {
      throw new TwitchReauthRequiredError(
        this.account.login,
        `no stored credential; run bun run players:add @${this.account.login}`,
      );
    }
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
    const client = this.options.loadClient();
    if (!client) {
      throw new TwitchTokenRequestError(
        'Twitch app credentials are missing; run bun run twitch:app',
        { transient: false },
      );
    }
    const response = await this.request(TWITCH_TOKEN_URL, REFRESH_ACTION, {
      method: POST_METHOD,
      body: new URLSearchParams({
        grant_type: REFRESH_TOKEN_GRANT_TYPE,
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
