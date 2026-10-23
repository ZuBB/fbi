import type { Logger } from '@logtape/logtape';

import type { AuthCredentialsRepository } from '../../infra/db/index.js';
import type { TwitchTokenService } from './twitch-token-service.js';

export type TwitchAccount = { login: string; userId: string };

export type TwitchClientCredentials = {
  clientId: string;
  clientSecret: string;
};

// `fetch`, narrowed to what the token code uses so tests can replace it.
export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type TwitchTokenServiceOptions = {
  account: TwitchAccount;
  // The Twitch application's credentials, stored by `bun run twitch:app`.
  loadClient: () => TwitchClientCredentials | null;
  repository: AuthCredentialsRepository;
  logger?: Logger;
  fetch?: FetchLike;
  now?: () => number;
};

export type TokenManagerOptions = {
  logger: Logger;
  tokens: TwitchTokenService;
};

export type TokenRequestErrorOptions = {
  status?: number;
  transient: boolean;
  revokedRefreshToken?: boolean;
  cause?: unknown;
};

export type RefreshedTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  scopes: string[] | null;
};

// The body of a successful `/oauth2/validate` call.
export type TokenValidationResponse = {
  login: string;
  user_id: string;
  expires_in?: number;
};

export type DevicePrompt = {
  verificationUri: string;
  userCode: string;
  expiresInSeconds: number;
};

export type AuthorizedAccount = {
  login: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  scopes: string[];
};

export type DeviceAuthorizationOptions = {
  client: TwitchClientCredentials;
  scopes: readonly string[];
  onPrompt: (prompt: DevicePrompt) => void;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export type DeviceCodeResponse = {
  device_code: string;
  expires_in: number;
  interval: number;
  user_code: string;
  verification_uri: string;
};

export type DeviceTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string[];
};
