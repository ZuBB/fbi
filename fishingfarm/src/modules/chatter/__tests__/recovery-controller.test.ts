import { describe, expect, test } from 'bun:test';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { TmiClient } from '../chatter-types.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';
import { createChatterRecoveryController } from '../connection/chatter-recovery-controller.js';

const logger = createNoopLogger();

describe('ChatterRecoveryController', (): void => {
  test('serializes concurrent recovery requests', async (): Promise<void> => {
    let reconnectCount = 0;
    let releaseReconnect: (() => void) | undefined;
    const client = {
      connectionStatus: { generation: 1, state: 'ready' },
      reconnect: async (): Promise<void> => {
        reconnectCount++;
        await new Promise<void>((resolve) => {
          releaseReconnect = resolve;
        });
      },
      waitUntilReady: async (): Promise<void> => {},
    } as TmiClient;
    const connection = createChatterConnectionController({
      now: (): number => 100,
      logger,
    });
    connection.setClient(client);
    connection.markJoined(client);
    const recovery = createChatterRecoveryController({
      connection,
      createClient: (): TmiClient => client,
      disposeClient: (): void => {},
      logger,
      connectionLogger: logger,
      setTimeout: (() => 1) as unknown as typeof globalThis.setTimeout,
      clearTimeout: (): void => {},
      watchdogMs: 1000,
      restartDelayMs: 100,
    });

    const first = recovery.recover('first');
    const second = recovery.recover('second');
    expect(first).toBe(second);
    expect(reconnectCount).toBe(1);
    releaseReconnect?.();
    await first;
  });
});
