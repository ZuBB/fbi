import { getLogger, type Logger } from '@logtape/logtape';

import { AuthCredentialsRepository } from '../../infra/db/index.js';
import type { AuthCredentialRow } from '../../infra/db/schema.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';

const MISSING_TWITCH_CREDENTIAL_AND_TWITCH_INITIAL_REFRES_F250CFC6_VALUE =
  'Missing Twitch credential and TWITCH_INITIAL_REFRESH_TOKEN is not set';
const FISHINGFARM_VALUE = 'fishingfarm';
const TOKEN_MANAGER_VALUE = 'token-manager';

const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';

type TwitchRefreshResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string[];
  token_type: string;
};

type TwitchTokenServiceOptions = {
  repository: AuthCredentialsRepository;
  logger?: Logger;
};

type RefreshTokenOptions = {
  refreshToken: string;
  existingCredential?: AuthCredentialRow;
};

export class MissingTwitchCredentialError extends Error {
  constructor() {
    super(MISSING_TWITCH_CREDENTIAL_AND_TWITCH_INITIAL_REFRES_F250CFC6_VALUE);
  }
}

const addMs = (date: Date, ms: number): Date => new Date(date.getTime() + ms);

const parseScopes = (credential: AuthCredentialRow | undefined): any[] => {
  if (!credential) {
    return [];
  }

  try {
    const parsed = JSON.parse(credential.scopes);

    return Array.isArray(parsed)
      ? parsed.filter((scope): boolean => typeof scope === 'string')
      : [];
  } catch {
    return [];
  }
};

export class TwitchTokenService {
  private readonly logger: Logger;

  constructor(private readonly options: TwitchTokenServiceOptions) {
    this.logger =
      options.logger ?? getLogger([FISHINGFARM_VALUE, TOKEN_MANAGER_VALUE]);
  }

  async getCredential(): Promise<AuthCredentialRow | null> {
    return this.options.repository.findCredential({
      provider: runtimeConfig.tokenManager.provider,
      purpose: runtimeConfig.tokenManager.purpose,
      userId: runtimeConfig.chatter.senderUserId,
    });
  }

  async ensureFreshCredential(): Promise<AuthCredentialRow> {
    const credential = await this.getCredential();

    if (!credential) {
      if (!runtimeConfig.tokenManager.initialRefreshToken) {
        throw new MissingTwitchCredentialError();
      }

      this.logger.info(
        'Importing initial Twitch refresh token into credential store',
      );

      return this.refreshAndStore({
        refreshToken: runtimeConfig.tokenManager.initialRefreshToken,
      });
    }

    const expiresAt = new Date(credential.expires_at);
    const refreshAt = addMs(
      new Date(),
      runtimeConfig.tokenManager.refreshSkewMs,
    );

    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= refreshAt) {
      this.logger.info('Refreshing Twitch access token');

      return this.refreshAndStore({
        refreshToken: credential.refresh_token,
        existingCredential: credential,
      });
    }

    return credential;
  }

  private async refreshAndStore({
    refreshToken,
    existingCredential,
  }: RefreshTokenOptions): Promise<{
    id: number;
    provider: string;
    purpose: string;
    username: string;
    user_id: string;
    access_token: string;
    refresh_token: string;
    expires_at: string;
    scopes: string;
    created_at: string;
    updated_at: string;
  }> {
    if (
      !runtimeConfig.tokenManager.clientId ||
      !runtimeConfig.tokenManager.clientSecret
    ) {
      throw new Error('TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are required');
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: runtimeConfig.tokenManager.clientId,
      client_secret: runtimeConfig.tokenManager.clientSecret,
    });
    const response = await fetch(TWITCH_TOKEN_URL, { method: 'POST', body });

    if (!response.ok) {
      throw new Error(
        `Twitch token refresh failed with HTTP ${response.status}`,
      );
    }

    const payload = (await response.json()) as TwitchRefreshResponse;
    const expiresAt = new Date(
      Date.now() + payload.expires_in * MILLISECONDS_PER_SECOND,
    ).toISOString();
    const scopes = payload.scope ?? parseScopes(existingCredential);

    await this.options.repository.upsertCredential({
      provider: runtimeConfig.tokenManager.provider,
      purpose: runtimeConfig.tokenManager.purpose,
      username: runtimeConfig.chatter.senderUsername,
      user_id: runtimeConfig.chatter.senderUserId,
      access_token: payload.access_token,
      refresh_token: payload.refresh_token ?? refreshToken,
      expires_at: expiresAt,
      scopes: JSON.stringify(scopes),
    });

    const credential = await this.getCredential();

    if (!credential) {
      throw new Error('Twitch credential was not available after refresh');
    }

    return credential;
  }

  async safeEnsureFreshCredential(): Promise<{
    id: number;
    provider: string;
    purpose: string;
    username: string;
    user_id: string;
    access_token: string;
    refresh_token: string;
    expires_at: string;
    scopes: string;
    created_at: string;
    updated_at: string;
  }> {
    try {
      return await this.ensureFreshCredential();
    } catch (error) {
      this.logger.error(`Twitch credential refresh failed: ${String(error)}`);

      throw error;
    }
  }
}
