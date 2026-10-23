import { describe, expect, test } from 'bun:test';

import { CHAT_SCOPES } from '../token-manager.constants.js';
import type { DevicePrompt } from '../token-manager.types.js';
import { authorizeWithDeviceCode } from '../twitch-device-authorization.js';

type Call = { url: string; body: string };

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status });

const DEVICE = {
  device_code: 'device-1',
  expires_in: 1800,
  interval: 5,
  user_code: 'ABCDEFGH',
  verification_uri: 'https://www.twitch.tv/activate?device-code=ABCDEFGH',
};
const TOKENS = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_in: 14_000,
  scope: ['chat:edit', 'chat:read'],
  token_type: 'bearer',
};

const createHarness = (
  replies: Response[],
): {
  calls: Call[];
  sleeps: number[];
  prompts: DevicePrompt[];
  clock: { ms: number };
  run: () => ReturnType<typeof authorizeWithDeviceCode>;
} => {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const prompts: DevicePrompt[] = [];
  const clock = { ms: 0 };
  return {
    calls,
    sleeps,
    prompts,
    clock,
    run: () =>
      authorizeWithDeviceCode({
        client: { clientId: 'client', clientSecret: 'secret' },
        scopes: CHAT_SCOPES,
        onPrompt: (prompt) => prompts.push(prompt),
        now: () => clock.ms,
        sleep: async (ms) => {
          sleeps.push(ms);
          clock.ms += ms;
        },
        fetch: async (url, init) => {
          const body = init?.body;
          calls.push({
            url,
            body: body instanceof URLSearchParams ? body.toString() : '',
          });
          const reply = replies.shift();
          if (!reply) throw new Error(`Unexpected request to ${url}`);
          return reply;
        },
      }),
  };
};

describe('authorizeWithDeviceCode', () => {
  test('waits for confirmation and returns the authorized account', async () => {
    const harness = createHarness([
      json(200, DEVICE),
      json(400, { status: 400, message: 'authorization_pending' }),
      json(400, { status: 400, message: 'slow_down' }),
      json(200, TOKENS),
      json(200, { login: 'GazdaZubb', user_id: '1392174604' }),
    ]);

    const account = await harness.run();

    expect(account).toEqual({
      login: 'gazdazubb',
      userId: '1392174604',
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresInSeconds: 14_000,
      scopes: ['chat:edit', 'chat:read'],
    });
    expect(harness.prompts).toEqual([
      {
        verificationUri: DEVICE.verification_uri,
        userCode: 'ABCDEFGH',
        expiresInSeconds: 1800,
      },
    ]);
    expect(harness.sleeps).toEqual([5_000, 5_000, 10_000]);
    expect(harness.calls[0]?.body).toBe(
      'client_id=client&scopes=chat%3Aread+chat%3Aedit',
    );
    expect(harness.calls[1]?.body).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code',
    );
  });

  test('gives up when the code expires unconfirmed', async () => {
    const pending = (): Response =>
      json(400, { status: 400, message: 'authorization_pending' });
    const harness = createHarness([
      json(200, { ...DEVICE, expires_in: 10 }),
      pending(),
      pending(),
    ]);

    expect(harness.run()).rejects.toThrow('expired');
  });

  test('reports a refusal from Twitch', async () => {
    const harness = createHarness([
      json(200, DEVICE),
      json(400, { status: 400, message: 'invalid device code' }),
    ]);

    expect(harness.run()).rejects.toThrow('invalid device code');
  });
});
