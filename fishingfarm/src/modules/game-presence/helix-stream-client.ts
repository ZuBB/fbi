import type { AuthClient } from '../../infra/db/index.js';
import type { Logger } from '../../shared/services/logger.js';
import { TWITCH_TOKEN_URL } from '../token-manager/token-manager.constants.js';
import type { FetchLike } from '../token-manager/token-manager.types.js';
import { StreamStatus } from './game-silence.decision.js';

type HelixStreamClientOptions = {
  channelUserId: string;
  fetch?: FetchLike;
  loadClient: () => AuthClient | null;
  logger: Logger;
};

type AppToken = { accessToken: string; clientId: string };

const STREAMS_URL = 'https://api.twitch.tv/helix/streams';
const REQUEST_TIMEOUT_MS = 10_000;
const HTTP_UNAUTHORIZED = 401;

// Asks Helix whether the channel is live, with an app token of its own, so no
// player's credential is touched. Any failure reads as 'unknown'.
export const createHelixStreamClient = (
  options: HelixStreamClientOptions,
): (() => Promise<StreamStatus>) => {
  const request = options.fetch ?? globalThis.fetch;
  let token: AppToken | null = null;
  let lastFailure: string | null = null;

  const requestToken = async (): Promise<AppToken> => {
    const client = options.loadClient();

    if (!client) {
      throw new Error('no Twitch app credentials; run bun run twitch:app');
    }

    const response = await request(TWITCH_TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: client.clientId,
        client_secret: client.clientSecret,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`app token request returned ${response.status}`);
    }

    const body = (await response.json()) as { access_token?: unknown };

    if (typeof body.access_token !== 'string') {
      throw new Error('app token response had no access token');
    }

    return { accessToken: body.access_token, clientId: client.clientId };
  };

  const readStatus = async (): Promise<StreamStatus> => {
    token ??= await requestToken();
    const response = await request(
      `${STREAMS_URL}?user_id=${options.channelUserId}`,
      {
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          'Client-Id': token.clientId,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      // An expired or revoked token is replaced on the next ask.
      if (response.status === HTTP_UNAUTHORIZED) token = null;
      throw new Error(`streams request returned ${response.status}`);
    }

    const body = (await response.json()) as { data?: unknown };

    if (!Array.isArray(body.data)) {
      throw new Error('streams response had no data list');
    }

    return body.data.length > 0 ? StreamStatus.Live : StreamStatus.Offline;
  };

  return async (): Promise<StreamStatus> => {
    try {
      const status = await readStatus();
      lastFailure = null;
      return status;
    } catch (error) {
      const failure = String(error);

      // Asked every minute, so the same failure is logged only once.
      if (failure !== lastFailure) {
        options.logger.warn(`Cannot read the stream status: ${failure}`);
        lastFailure = failure;
      }

      return StreamStatus.Unknown;
    }
  };
};
