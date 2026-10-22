import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import type { TwitchClientCredentials } from './twitch-token-service.js';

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

type DeviceAuthorizationOptions = {
  client: TwitchClientCredentials;
  scopes: readonly string[];
  onPrompt: (prompt: DevicePrompt) => void;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

type DeviceCodeResponse = {
  device_code: string;
  expires_in: number;
  interval: number;
  user_code: string;
  verification_uri: string;
};

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string[];
};

type ValidationResponse = { login: string; user_id: string };

// The chat scopes the bot needs; IRC login and sending both use them.
export const CHAT_SCOPES = ['chat:read', 'chat:edit'] as const;

const DEVICE_URL = 'https://id.twitch.tv/oauth2/device';
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate';
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
const POST_METHOD = 'POST';
const PENDING_MESSAGE = 'authorization_pending';
const SLOW_DOWN_MESSAGE = 'slow_down';
const SLOW_DOWN_STEP_SECONDS = 5;
const SCOPE_SEPARATOR = ' ';

const readMessage = async (response: Response): Promise<string> => {
  const text = await response.text().catch((): string => '');
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === 'string') return parsed.message;
  } catch {
    // Not JSON; report the raw body.
  }
  return text.trim() || `HTTP ${response.status}`;
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve): void => {
    setTimeout(resolve, ms);
  });

// Twitch's device code flow: the user opens a link in a browser logged in as
// the account and confirms; meanwhile this polls until the grant arrives.
export async function authorizeWithDeviceCode(
  options: DeviceAuthorizationOptions,
): Promise<AuthorizedAccount> {
  const request = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const scopes = options.scopes.join(SCOPE_SEPARATOR);

  const deviceResponse = await request(DEVICE_URL, {
    method: POST_METHOD,
    body: new URLSearchParams({ client_id: options.client.clientId, scopes }),
  });
  if (!deviceResponse.ok) {
    throw new Error(
      `Twitch refused the device authorization: ${await readMessage(deviceResponse)}`,
    );
  }
  const device = (await deviceResponse.json()) as DeviceCodeResponse;
  options.onPrompt({
    verificationUri: device.verification_uri,
    userCode: device.user_code,
    expiresInSeconds: device.expires_in,
  });

  const deadline = now() + device.expires_in * MILLISECONDS_PER_SECOND;
  let intervalSeconds = device.interval;
  while (now() < deadline) {
    await sleep(intervalSeconds * MILLISECONDS_PER_SECOND);
    const response = await request(TOKEN_URL, {
      method: POST_METHOD,
      body: new URLSearchParams({
        client_id: options.client.clientId,
        client_secret: options.client.clientSecret,
        scopes,
        device_code: device.device_code,
        grant_type: DEVICE_GRANT_TYPE,
      }),
    });
    if (response.ok) {
      return toAuthorizedAccount(
        (await response.json()) as TokenResponse,
        request,
      );
    }
    const message = await readMessage(response);
    if (message === PENDING_MESSAGE) continue;
    if (message === SLOW_DOWN_MESSAGE) {
      intervalSeconds += SLOW_DOWN_STEP_SECONDS;
      continue;
    }
    throw new Error(`Twitch refused the authorization: ${message}`);
  }
  throw new Error('The device code expired before it was confirmed');
}

const toAuthorizedAccount = async (
  tokens: TokenResponse,
  request: NonNullable<DeviceAuthorizationOptions['fetch']>,
): Promise<AuthorizedAccount> => {
  const response = await request(VALIDATE_URL, {
    headers: { Authorization: `OAuth ${tokens.access_token}` },
  });
  if (!response.ok) {
    throw new Error(
      `Twitch did not validate the new token: ${await readMessage(response)}`,
    );
  }
  const identity = (await response.json()) as ValidationResponse;
  return {
    login: identity.login.toLowerCase(),
    userId: identity.user_id,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresInSeconds: tokens.expires_in,
    scopes: tokens.scope ?? [],
  };
};
