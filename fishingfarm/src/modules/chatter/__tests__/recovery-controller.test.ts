import { describe, expect, test } from 'bun:test';

import { chatterConfig } from '../chatter-config.js';
import type { TmiClient } from '../chatter-types.js';
import {
  createRuntimeHarness,
  RESTART_DELAY_MS,
  RESTART_MAX_DELAY_MS,
  WATCHDOG_DELAY_MS,
  type RuntimeHarness,
} from './support/runtime-harness.js';

type Listener = (payload: unknown) => void;

class FakeClient {
  readonly listeners = new Map<string, Set<Listener>>();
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
  open = false;
  connectCount = 0;
  closeCount = 0;

  constructor(private readonly failConnect: boolean) {}

  on(event: string, listener: Listener): this {
    const listeners = this.listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }
  off(event: string, listener: Listener): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }
  emit(event: string, payload?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }
  listenerCount(): number {
    let count = 0;
    for (const listeners of this.listeners.values()) count += listeners.size;
    return count;
  }
  connect(): void {
    this.connectCount++;
    if (this.failConnect) throw new Error('WebSocket constructor failed');
    this.open = true;
  }
  close(): void {
    this.closeCount++;
    this.open = false;
  }
}

type Harness = RuntimeHarness & {
  clients: FakeClient[];
  client(index: number): FakeClient;
  live(): FakeClient[];
  attached(): FakeClient[];
};

const channel = {
  login: chatterConfig.expectedChannelLogin,
  toString: (): string => `#${chatterConfig.expectedChannelLogin}`,
};

const createHarness = (failingConnects: number[] = []): Harness => {
  const clients: FakeClient[] = [];
  const harness = createRuntimeHarness((): TmiClient => {
    const client = new FakeClient(failingConnects.includes(clients.length));
    clients.push(client);
    return client;
  });
  return {
    ...harness,
    clients,
    client: (index: number): FakeClient => {
      const client = clients[index];
      if (!client) throw new Error(`Expected client ${index}`);
      return client;
    },
    live: (): FakeClient[] => clients.filter((client) => client.open),
    attached: (): FakeClient[] =>
      clients.filter((client) => client.listenerCount() > 0),
  };
};

// Recovery replaces clients on the next microtask.
const settle = (): Promise<void> => Bun.sleep(0);

// What Bun's synchronous close makes the library emit for one failure.
const failOpenSocket = (client: FakeClient): void => {
  client.emit('reconnecting', { reason: 'Socket was closed unexpectedly' });
  client.emit('close', {
    reason: '',
    code: 1000,
    wasCloseCalled: false,
    generation: 1,
  });
  client.emit('reconnecting', { reason: 'Ping timeout exceeded' });
};

const startReady = async (harness: Harness): Promise<void> => {
  await harness.runtime.start();
  harness.client(0).emit('join', { channel });
};

// Fails the starting client and returns the pending retry delays.
const failNewestStart = async (harness: Harness): Promise<number[]> => {
  harness
    .client(harness.clients.length - 1)
    .emit('reconnecting', { reason: 'WebSocket open timeout exceeded' });
  await settle();
  return harness.timers.pendingDelays().filter((delay) => delay > 0);
};

describe('Twitch IRC client recovery', (): void => {
  test('retires the replaced client and keeps it from reconnecting', async (): Promise<void> => {
    const harness = createHarness();
    await startReady(harness);

    failOpenSocket(harness.client(0));
    await settle();

    expect(harness.clients).toHaveLength(2);
    expect(harness.live()).toEqual([harness.client(1)]);
    expect(harness.attached()).toEqual([harness.client(1)]);
    // The reconnect timer close() could not cancel fires later.
    harness.client(0).connect();
    expect(harness.client(0).open).toBe(false);
    expect(harness.client(0).connectCount).toBe(1);
    await harness.runtime.stop();
  });

  test('retires a replacement that fails to start, then retries once', async (): Promise<void> => {
    const harness = createHarness();
    await startReady(harness);
    failOpenSocket(harness.client(0));
    await settle();

    harness.client(1).emit('reconnecting', {
      reason: 'WebSocket open timeout exceeded',
    });
    await settle();

    expect(harness.clients).toHaveLength(2);
    expect(harness.live()).toEqual([]);
    expect(harness.attached()).toEqual([]);
    expect(harness.timers.pendingDelays()).toContain(RESTART_DELAY_MS);

    harness.timers.run(RESTART_DELAY_MS);
    await settle();
    expect(harness.clients).toHaveLength(3);
    expect(harness.live()).toEqual([harness.client(2)]);
    expect(harness.attached()).toEqual([harness.client(2)]);
    await harness.runtime.stop();
  });

  test('retires a replacement whose connect throws', async (): Promise<void> => {
    const harness = createHarness([1]);
    await startReady(harness);

    failOpenSocket(harness.client(0));
    await settle();

    expect(harness.client(1).closeCount).toBe(1);
    expect(harness.attached()).toEqual([]);
    harness.timers.run(RESTART_DELAY_MS);
    await settle();
    expect(harness.live()).toEqual([harness.client(2)]);
    expect(harness.attached()).toEqual([harness.client(2)]);
    await harness.runtime.stop();
  });

  test('lets the watchdog, not other requests, restart a starting client', async (): Promise<void> => {
    const harness = createHarness();
    await startReady(harness);
    failOpenSocket(harness.client(0));
    await settle();

    harness.client(1).emit('error', new Error('Failed to join channel'));
    harness.client(1).emit('close', {
      reason: '',
      code: 1006,
      wasCloseCalled: false,
      generation: 1,
    });
    await settle();
    expect(harness.clients).toHaveLength(2);
    expect(harness.live()).toEqual([harness.client(1)]);

    harness.timers.run(WATCHDOG_DELAY_MS);
    await settle();
    expect(harness.live()).toEqual([]);
    harness.timers.run(RESTART_DELAY_MS);
    await settle();
    expect(harness.clients).toHaveLength(3);
    expect(harness.live()).toEqual([harness.client(2)]);
    expect(harness.attached()).toEqual([harness.client(2)]);
    await harness.runtime.stop();
  });

  test('backs off repeated failed starts up to the cap until a client joins', async (): Promise<void> => {
    const harness = createHarness();
    await startReady(harness);
    failOpenSocket(harness.client(0));
    await settle();

    const delays: number[] = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      const [delay = 0] = await failNewestStart(harness);
      delays.push(delay);
      expect(harness.live()).toEqual([]);
      harness.timers.run(delay);
      await settle();
      expect(harness.live()).toHaveLength(1);
    }
    expect(RESTART_DELAY_MS).toBe(1_000);
    expect(RESTART_MAX_DELAY_MS).toBe(30_000);
    expect(delays).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000,
    ]);

    const joined = harness.client(harness.clients.length - 1);
    joined.emit('join', { channel });
    failOpenSocket(joined);
    await settle();
    expect(await failNewestStart(harness)).toEqual([RESTART_DELAY_MS]);
    await harness.runtime.stop();
  });

  test('keeps one client through repeated failures and closes it on stop', async (): Promise<void> => {
    const harness = createHarness();
    await startReady(harness);

    for (let round = 0; round < 5; round++) {
      const current = harness.client(harness.clients.length - 1);
      current.emit('join', { channel });
      failOpenSocket(current);
      await settle();
      expect(harness.live()).toHaveLength(1);
      expect(harness.attached()).toHaveLength(1);
    }
    expect(harness.clients).toHaveLength(6);

    await harness.runtime.stop();
    expect(harness.live()).toEqual([]);
    expect(harness.attached()).toEqual([]);
  });
});
