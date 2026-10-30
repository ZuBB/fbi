import { describe, expect, test } from 'bun:test';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { ChatterRuntime } from '../chatter-runtime.js';
import type { TmiClient } from '../chatter-types.js';

const logger = createNoopLogger();

class FakeClient {
  readonly listeners = new Map<string, Set<(...args: never[]) => void>>();
  readonly connectionStatus = {
    generation: 1,
    state: 'disconnected',
    lastInboundAt: undefined,
    lastPongReceivedAt: undefined,
  };
  readonly keepalive = {
    pingIntervalSeconds: 15,
    pingTimeoutSeconds: 10,
    latencyMs: 0,
  };
  connectCount = 0;
  closeCount = 0;

  on(event: string, listener: (...args: never[]) => void): this {
    const listeners = this.listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }
  off(event: string, listener: (...args: never[]) => void): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }
  connect(): void {
    this.connectCount++;
  }
  close(): void {
    this.closeCount++;
  }
}

const createScheduler = (): MessageScheduler =>
  ({
    onChange: (): (() => boolean) => (): boolean => true,
    millisecondsUntilNextAttempt: (): number => 0,
    claimNext: async (): Promise<null> => null,
  }) as unknown as MessageScheduler;

describe('ChatterRuntime lifecycle', (): void => {
  test('starts once and releases owned resources on idempotent stop', async (): Promise<void> => {
    const clients: FakeClient[] = [];
    let queueCloseCount = 0;
    let intervalClearCount = 0;
    const runtime = new ChatterRuntime({
      login: 'gazdazubb',
      playerId: '@gazdazubb',
      readsChat: true,
      createClient: (): TmiClient => {
        const client = new FakeClient();
        clients.push(client);
        return client;
      },
      credentials: {
        ensure: async (): Promise<object> => ({}),
        refresh: async (): Promise<object> => ({}),
        markNeedsReauth: async (): Promise<void> => {},
        isReauthRequired: (): boolean => false,
      },
      queue: {
        add: async (): Promise<void> => {},
        close: async (): Promise<void> => {
          queueCloseCount++;
        },
      } as never,
      scheduler: createScheduler(),
      logger,
      connectionLogger: logger,
      transcript: { write(): void {} } as never,
      now: (): number => 1000,
      setTimeout: (() => 1) as unknown as typeof globalThis.setTimeout,
      clearTimeout: (): void => {},
      setInterval: (() => 2) as unknown as typeof globalThis.setInterval,
      clearInterval: (): void => {
        intervalClearCount++;
      },
    });

    await runtime.start();
    expect(clients).toHaveLength(1);
    const firstClient = clients[0];
    if (!firstClient) throw new Error('Expected a client');
    expect(firstClient.connectCount).toBe(1);
    expect(
      [...firstClient.listeners.values()].every((items) => items.size === 1),
    ).toBe(true);

    await runtime.stop();
    await runtime.stop();
    expect(firstClient.closeCount).toBe(1);
    expect(
      [...firstClient.listeners.values()].every((items) => items.size === 0),
    ).toBe(true);
    expect(queueCloseCount).toBe(1);
    expect(intervalClearCount).toBe(1);
  });
});
