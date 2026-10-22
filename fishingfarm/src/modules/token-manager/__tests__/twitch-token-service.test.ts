import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../infra/db/client.js';
import { AuthCredentialsRepository } from '../../../infra/db/repositories/auth-credentials-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import {
  TwitchReauthRequiredError,
  TwitchTokenRequestError,
} from '../twitch-token-errors.js';
import { TwitchTokenService } from '../twitch-token-service.js';

type FetchCall = { url: string; init?: RequestInit };
type FakeReply = Response | Error | (() => Promise<Response>);

const ACCOUNT = { login: 'gazdazubb', userId: '1392174604' };
const START_MS = Date.parse('2026-10-22T12:00:00.000Z');
const HOUR_MS = 3_600_000;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const refreshed = (accessToken: string): Response =>
  json(200, {
    access_token: accessToken,
    refresh_token: 'refresh-1',
    expires_in: 14_000,
    scope: ['chat:edit', 'chat:read'],
    token_type: 'bearer',
  });

describe('TwitchTokenService', () => {
  let db: AppDatabase;
  let repository: AuthCredentialsRepository;
  let nowMs: number;
  let calls: FetchCall[];
  let replies: FakeReply[];

  const createService = (): TwitchTokenService =>
    new TwitchTokenService({
      account: ACCOUNT,
      loadClient: (): { clientId: string; clientSecret: string } => ({
        clientId: 'client',
        clientSecret: 'secret',
      }),
      repository,
      logger: createNoopLogger(),
      now: (): number => nowMs,
      fetch: async (url: string, init?: RequestInit): Promise<Response> => {
        calls.push({ url, init });
        const reply = replies.shift();
        if (!reply) throw new Error(`Unexpected request to ${url}`);
        if (reply instanceof Error) throw reply;
        return typeof reply === 'function' ? reply() : reply;
      },
    });

  const storeCredential = async (expiresInMs: number): Promise<void> => {
    await repository.upsertCredential({
      provider: 'twitch',
      purpose: 'chat',
      username: ACCOUNT.login,
      user_id: ACCOUNT.userId,
      access_token: 'access-0',
      refresh_token: 'refresh-1',
      expires_at: new Date(nowMs + expiresInMs).toISOString(),
      scopes: '["chat:edit","chat:read"]',
    });
  };

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new AuthCredentialsRepository(db);
    nowMs = START_MS;
    calls = [];
    replies = [];
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('reuses a credential that is not close to expiry', async () => {
    await storeCredential(HOUR_MS);

    const credential = await createService().ensureFreshCredential();

    expect(credential.access_token).toBe('access-0');
    expect(calls).toHaveLength(0);
  });

  test('refreshes an expiring credential once for concurrent callers', async () => {
    await storeCredential(60_000);
    replies.push(refreshed('access-1'));
    const service = createService();

    const results = await Promise.all([
      service.ensureFreshCredential(),
      service.ensureFreshCredential(),
    ]);

    expect(calls).toHaveLength(1);
    expect(results.map((row) => row.access_token)).toEqual([
      'access-1',
      'access-1',
    ]);
  });

  test('stops calling Twitch once it rejects the refresh token', async () => {
    await storeCredential(60_000);
    replies.push(json(400, { status: 400, message: 'Invalid refresh token' }));
    const service = createService();

    expect(service.ensureFreshCredential()).rejects.toBeInstanceOf(
      TwitchReauthRequiredError,
    );
    await Bun.sleep(0);
    expect(service.ensureFreshCredential()).rejects.toBeInstanceOf(
      TwitchReauthRequiredError,
    );
    await Bun.sleep(0);

    const stored = await service.getCredential();
    expect(calls).toHaveLength(1);
    expect(stored?.status).toBe('needs_reauth');
    expect(stored?.last_error).toContain('Invalid refresh token');
  });

  test('a new grant clears the re-authorization state', async () => {
    await storeCredential(60_000);
    replies.push(json(400, { status: 400, message: 'Invalid refresh token' }));
    const service = createService();
    await service.ensureFreshCredential().catch((): void => {});

    await storeCredential(HOUR_MS);

    expect((await service.ensureFreshCredential()).status).toBe('active');
  });

  test('backs off after a network failure and keeps a token that still works', async () => {
    await storeCredential(60_000);
    replies.push(new TypeError('Unable to connect'));
    const service = createService();

    expect((await service.ensureFreshCredential()).access_token).toBe(
      'access-0',
    );
    expect((await service.ensureFreshCredential()).access_token).toBe(
      'access-0',
    );
    expect(calls).toHaveLength(1);

    nowMs += 30_000;
    replies.push(refreshed('access-1'));
    expect((await service.ensureFreshCredential()).access_token).toBe(
      'access-1',
    );
    expect(calls).toHaveLength(2);
  });

  test('reports the failure when the stored token has already expired', async () => {
    await storeCredential(-1_000);
    replies.push(json(503, { status: 503, message: 'Service Unavailable' }));
    const service = createService();

    const failure = await service
      .ensureFreshCredential()
      .catch((error: unknown): unknown => error);

    expect(failure).toBeInstanceOf(TwitchTokenRequestError);
    expect((failure as TwitchTokenRequestError).message).toContain(
      'HTTP 503: Service Unavailable',
    );
    expect((await service.getCredential())?.status).toBe('active');
  });

  test('a forced refresh reports a network failure instead of the old token', async () => {
    await storeCredential(HOUR_MS);
    replies.push(new TypeError('Unable to connect'));

    const failure = await createService()
      .ensureFreshCredential({ force: true })
      .catch((error: unknown): unknown => error);

    expect(failure).toBeInstanceOf(TwitchTokenRequestError);
  });

  test('refreshes when validation finds a revoked access token', async () => {
    await storeCredential(HOUR_MS);
    replies.push(json(401, { status: 401, message: 'invalid access token' }));
    replies.push(refreshed('access-1'));
    const service = createService();

    await service.validate();

    expect(calls.map((call) => call.url)).toEqual([
      'https://id.twitch.tv/oauth2/validate',
      'https://id.twitch.tv/oauth2/token',
    ]);
    expect((await service.getCredential())?.access_token).toBe('access-1');
  });

  test('records a successful validation', async () => {
    await storeCredential(HOUR_MS);
    replies.push(json(200, { user_id: ACCOUNT.userId, expires_in: 3_000 }));
    const service = createService();

    await service.validate();

    expect((await service.getCredential())?.validated_at).toBe(
      new Date(START_MS).toISOString(),
    );
  });

  test('keeps a new grant written while a refresh was in flight', async () => {
    await storeCredential(60_000);
    replies.push(async (): Promise<Response> => {
      await repository.upsertCredential({
        provider: 'twitch',
        purpose: 'chat',
        username: ACCOUNT.login,
        user_id: ACCOUNT.userId,
        access_token: 'access-new-grant',
        refresh_token: 'refresh-new-grant',
        expires_at: new Date(nowMs + HOUR_MS).toISOString(),
        scopes: '[]',
      });
      return refreshed('access-stale');
    });

    const credential = await createService().ensureFreshCredential();

    expect(credential.access_token).toBe('access-new-grant');
    expect(credential.refresh_token).toBe('refresh-new-grant');
  });
});
