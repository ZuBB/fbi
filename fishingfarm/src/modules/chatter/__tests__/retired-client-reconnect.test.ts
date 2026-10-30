import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { Client } from '@tmi.js/chat';

import { chatterConfig } from '../chatter-config.js';
import type { TmiClient } from '../chatter-types.js';
import {
  createRuntimeHarness,
  RESTART_DELAY_MS,
  WATCHDOG_DELAY_MS,
} from './support/runtime-harness.js';

type SocketHandler = ((event: unknown) => void) | null;

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;
const CHANNEL = chatterConfig.expectedChannelLogin;
// Long enough to let the library's 1 ms reconnect timers fire.
const LIBRARY_TIMERS_MS = 30;

// Behaves like Bun 1.3's WebSocket client: close() on an open socket fires
// onclose before it returns; on a connecting socket it aborts asynchronously.
class BunLikeWebSocket {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSING = CLOSING;
  static readonly CLOSED = CLOSED;
  static instances: BunLikeWebSocket[] = [];

  readyState = CONNECTING;
  onopen: SocketHandler = null;
  onmessage: SocketHandler = null;
  onclose: SocketHandler = null;
  onerror: SocketHandler = null;

  constructor(readonly url: string) {
    BunLikeWebSocket.instances.push(this);
  }

  static live(): BunLikeWebSocket[] {
    return BunLikeWebSocket.instances.filter(
      (socket) => socket.readyState !== CLOSED,
    );
  }

  open(): void {
    this.readyState = OPEN;
    this.onopen?.({});
  }
  receive(line: string): void {
    this.onmessage?.({ data: line });
  }
  send(): void {}
  close(): void {
    if (this.readyState === CONNECTING) {
      this.readyState = CLOSING;
      queueMicrotask((): void => {
        this.readyState = CLOSED;
        this.onclose?.({ code: 1006, reason: '', wasClean: false });
      });
      return;
    }
    this.readyState = CLOSED;
    this.onclose?.({ code: 1000, reason: '', wasClean: true });
  }
}

const realWebSocket = globalThis.WebSocket;

const createClient =
  (clients: Client[], token: () => Promise<string>) => (): TmiClient => {
    const client = new Client({
      token,
      channels: [CHANNEL],
      reconnectBaseDelayMs: 1,
      random: (): number => 0,
    });
    clients.push(client);
    return client;
  };

const socket = (index: number): BunLikeWebSocket => {
  const found = BunLikeWebSocket.instances[index];
  if (!found) throw new Error(`Expected socket ${index}`);
  return found;
};

// Opens the socket and walks the client to a joined channel.
const joinChannel = async (target: BunLikeWebSocket): Promise<void> => {
  target.open();
  await Bun.sleep(0);
  target.receive(':tmi.twitch.tv 376 gazdazubb :>');
  target.receive(`@room-id=1 :tmi.twitch.tv ROOMSTATE #${CHANNEL}`);
};

describe('a retired Twitch IRC client', (): void => {
  beforeEach((): void => {
    BunLikeWebSocket.instances = [];
    globalThis.WebSocket = BunLikeWebSocket as unknown as typeof WebSocket;
  });
  afterEach((): void => {
    globalThis.WebSocket = realWebSocket;
  });

  test('stays closed when Twitch asks a joined client to reconnect', async (): Promise<void> => {
    const clients: Client[] = [];
    const { runtime } = createRuntimeHarness(
      createClient(clients, async (): Promise<string> => 'token'),
    );
    await runtime.start();
    await joinChannel(socket(0));

    socket(0).receive(':tmi.twitch.tv RECONNECT');
    await Bun.sleep(LIBRARY_TIMERS_MS);

    expect(clients).toHaveLength(2);
    expect(BunLikeWebSocket.instances).toHaveLength(2);
    expect(BunLikeWebSocket.live()).toEqual([socket(1)]);
    expect(clients[1]?.socket).toBe(socket(1) as unknown as WebSocket);
    await runtime.stop();
    expect(BunLikeWebSocket.live()).toEqual([]);
  });

  test('stays closed when it is retired while its token resolves', async (): Promise<void> => {
    const clients: Client[] = [];
    let releaseToken: (() => void) | undefined;
    const { runtime, timers } = createRuntimeHarness(
      createClient(
        clients,
        (): Promise<string> =>
          new Promise((resolve): void => {
            releaseToken = (): void => resolve('token');
          }),
      ),
    );
    await runtime.start();
    socket(0).open();

    timers.run(WATCHDOG_DELAY_MS);
    releaseToken?.();
    await Bun.sleep(LIBRARY_TIMERS_MS);
    expect(BunLikeWebSocket.instances).toHaveLength(1);

    timers.run(RESTART_DELAY_MS);
    await Bun.sleep(0);
    expect(clients).toHaveLength(2);
    expect(BunLikeWebSocket.live()).toEqual([socket(1)]);
    await runtime.stop();
  });
});
