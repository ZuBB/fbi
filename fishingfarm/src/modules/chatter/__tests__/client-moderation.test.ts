import { afterEach, describe, expect, test } from 'bun:test';

import {
  TwitchTimeoutsRepository,
  twitchTimeouts,
} from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { ChannelModeration, TmiClient } from '../chatter-types.js';
import { attachChatterClientListeners } from '../connection/chatter-client-listeners.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';

type Listener = (payload: unknown) => void;

const SENT_AT = Date.parse('2026-11-18T10:00:00.000Z');

const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();

afterEach(() => {
  for (const db of databases) closeInMemoryDatabase(db);
  databases.clear();
});

const attach = (): {
  emit: (event: string, payload: unknown) => void;
  seen: ChannelModeration[];
} => {
  const logger = createNoopLogger();
  const listeners = new Map<string, Listener>();
  const client = {
    connectionStatus: { generation: 1, state: 'ready' },
    on: (event: string, listener: Listener): void => {
      listeners.set(event, listener);
    },
    off: (): void => {},
  } as unknown as TmiClient;
  const connection = createChatterConnectionController({
    now: (): number => 0,
    logger,
  });
  connection.setClient(client);
  const seen: ChannelModeration[] = [];
  attachChatterClientListeners(client, {
    connection,
    expectedChannelLogin: 'homkasfishingbot',
    logger,
    connectionLogger: logger,
    handleMessage: async (): Promise<void> => {},
    recover: async (): Promise<void> => {},
    handleAuthenticationError: (): boolean => false,
    armWatchdog: (): void => {},
    handleRefusal: (): void => {},
    handleTimeout: (): void => {},
    handleModeration: (event): void => {
      seen.push(event);
    },
    reportNotice: (): void => {},
    markRecoveryReady: (): void => {},
    wakeSender: (): void => {},
  });
  return {
    emit: (event, payload): void => listeners.get(event)?.(payload),
    seen,
  };
};

describe("Twitch's own timeouts", () => {
  test('pass on timeouts and bans, not cleared chat', () => {
    const { emit, seen } = attach();
    emit('moderation', {
      type: 'timeout',
      user: { id: '1392174604', login: 'gazdazubb' },
      duration: 300,
      timestamp: SENT_AT,
    });
    emit('moderation', {
      type: 'ban',
      user: { id: '42', login: 'spammer' },
      timestamp: SENT_AT,
    });
    emit('moderation', { type: 'clearChat', timestamp: SENT_AT });

    expect(seen).toEqual([
      {
        kind: 'timeout',
        login: 'gazdazubb',
        userId: '1392174604',
        durationSeconds: 300,
        occurredAtMs: SENT_AT,
      },
      {
        kind: 'ban',
        login: 'spammer',
        userId: '42',
        durationSeconds: null,
        occurredAtMs: SENT_AT,
      },
    ]);
  });

  test('are stored once though every connection sees them', () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const repository = new TwitchTimeoutsRepository(db);
    const stored = ['@gazdazubb', '@dusk_rue', '@plainvale'].map((observer) =>
      repository.record({
        targetLogin: 'gazdazubb',
        targetUserId: '1392174604',
        playerId: '@gazdazubb',
        kind: 'timeout',
        durationSeconds: 300,
        occurredAt: new Date(SENT_AT).toISOString(),
        observedByPlayerId: observer,
        recordedAt: new Date(SENT_AT).toISOString(),
      }),
    );

    expect(stored).toEqual([true, false, false]);
    expect(db.select().from(twitchTimeouts).all()).toEqual([
      expect.objectContaining({
        target_login: 'gazdazubb',
        duration_seconds: 300,
        observed_by_player_id: '@gazdazubb',
      }),
    ]);
  });
});
