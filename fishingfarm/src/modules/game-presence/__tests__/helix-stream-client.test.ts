import { describe, expect, test } from 'bun:test';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { StreamStatus } from '../game-silence.decision.js';
import { createHelixStreamClient } from '../helix-stream-client.js';

const TOKEN = { access_token: 'app-token' };

const clientAnswering = (
  responses: Response[],
): { read: () => Promise<StreamStatus>; urls: string[] } => {
  const urls: string[] = [];
  const read = createHelixStreamClient({
    channelUserId: '42',
    loadClient: () => ({ clientId: 'id', clientSecret: 'secret' }),
    logger: createNoopLogger(),
    fetch: async (input): Promise<Response> => {
      urls.push(input);
      return responses.shift() ?? new Response(null, { status: 500 });
    },
  });

  return { read, urls };
};

describe('the Helix stream status', () => {
  test('reads live and offline with one app token', async () => {
    const { read, urls } = clientAnswering([
      Response.json(TOKEN),
      Response.json({ data: [{ type: 'live' }] }),
      Response.json({ data: [] }),
    ]);

    expect(await read()).toBe(StreamStatus.Live);
    expect(await read()).toBe(StreamStatus.Offline);
    expect(urls).toHaveLength(3);
    expect(urls[1]).toBe('https://api.twitch.tv/helix/streams?user_id=42');
  });

  test('is unknown on failure and replaces a refused token', async () => {
    const { read } = clientAnswering([
      Response.json(TOKEN),
      new Response(null, { status: 401 }),
      Response.json(TOKEN),
      Response.json({ data: [] }),
    ]);

    expect(await read()).toBe(StreamStatus.Unknown);
    expect(await read()).toBe(StreamStatus.Offline);
  });

  test('is unknown without app credentials', async () => {
    const read = createHelixStreamClient({
      channelUserId: '42',
      loadClient: () => null,
      logger: createNoopLogger(),
    });

    expect(await read()).toBe(StreamStatus.Unknown);
  });
});
