import { MILLISECONDS_PER_SECOND } from '../../shared/constants/time.js';
import {
  DEVICE_AUTHORIZATION_PENDING,
  DEVICE_GRANT_TYPE,
  DEVICE_SLOW_DOWN,
  DEVICE_SLOW_DOWN_STEP_SECONDS,
  POST_METHOD,
  SCOPE_SEPARATOR,
  TWITCH_DEVICE_URL,
  TWITCH_TOKEN_URL,
  TWITCH_VALIDATE_URL,
} from './token-manager.constants.js';
import type {
  AuthorizedAccount,
  DeviceAuthorizationOptions,
  DeviceCodeResponse,
  DeviceTokenResponse,
  FetchLike,
  TokenValidationResponse,
} from './token-manager.types.js';
import { readErrorMessage, sleep } from './token-manager.utils.js';

// The new token is validated to learn which account the user confirmed.
const toAuthorizedAccount = async (
  tokens: DeviceTokenResponse,
  request: FetchLike,
): Promise<AuthorizedAccount> => {
  const response = await request(TWITCH_VALIDATE_URL, {
    headers: { Authorization: `OAuth ${tokens.access_token}` },
  });
  if (!response.ok) {
    throw new Error(
      `Twitch did not validate the new token: ${await readErrorMessage(response)}`,
    );
  }
  const identity = (await response.json()) as TokenValidationResponse;
  return {
    login: identity.login.toLowerCase(),
    userId: identity.user_id,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresInSeconds: tokens.expires_in,
    scopes: tokens.scope ?? [],
  };
};

// Polls the token endpoint until the user confirms or the code expires.
const pollForTokens = async (
  device: DeviceCodeResponse,
  options: DeviceAuthorizationOptions,
  scopes: string,
): Promise<DeviceTokenResponse> => {
  const request = options.fetch ?? globalThis.fetch;
  const wait = options.sleep ?? sleep;
  const now = options.now ?? Date.now;
  const deadline = now() + device.expires_in * MILLISECONDS_PER_SECOND;
  let intervalSeconds = device.interval;
  while (now() < deadline) {
    await wait(intervalSeconds * MILLISECONDS_PER_SECOND);
    const response = await request(TWITCH_TOKEN_URL, {
      method: POST_METHOD,
      body: new URLSearchParams({
        client_id: options.client.clientId,
        client_secret: options.client.clientSecret,
        scopes,
        device_code: device.device_code,
        grant_type: DEVICE_GRANT_TYPE,
      }),
    });
    if (response.ok) return (await response.json()) as DeviceTokenResponse;
    const message = await readErrorMessage(response);
    if (message === DEVICE_AUTHORIZATION_PENDING) continue;
    if (message === DEVICE_SLOW_DOWN) {
      intervalSeconds += DEVICE_SLOW_DOWN_STEP_SECONDS;
      continue;
    }
    throw new Error(`Twitch refused the authorization: ${message}`);
  }
  throw new Error('The device code expired before it was confirmed');
};

// Twitch's device code flow: the user opens a link in a browser logged in as
// the account and confirms; meanwhile this polls until the grant arrives.
export async function authorizeWithDeviceCode(
  options: DeviceAuthorizationOptions,
): Promise<AuthorizedAccount> {
  const request = options.fetch ?? globalThis.fetch;
  const scopes = options.scopes.join(SCOPE_SEPARATOR);
  const deviceResponse = await request(TWITCH_DEVICE_URL, {
    method: POST_METHOD,
    body: new URLSearchParams({ client_id: options.client.clientId, scopes }),
  });
  if (!deviceResponse.ok) {
    throw new Error(
      `Twitch refused the device authorization: ${await readErrorMessage(deviceResponse)}`,
    );
  }
  const device = (await deviceResponse.json()) as DeviceCodeResponse;
  options.onPrompt({
    verificationUri: device.verification_uri,
    userCode: device.user_code,
    expiresInSeconds: device.expires_in,
  });
  return toAuthorizedAccount(
    await pollForTokens(device, options, scopes),
    request,
  );
}
