import { describe, expect, test } from 'bun:test';

import type { LoggerInstance } from '../../../shared/index.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';
import type { TmiClient } from '../chatter-types.js';

const logger = { info(): void {}, warn(): void {}, error(): void {} } as LoggerInstance;
const fakeClient = (generation: number): TmiClient => ({
  connectionStatus: { generation, state: 'ready' },
} as TmiClient);

describe('ChatterConnectionController', (): void => {
  test('only exposes a current joined client as a send target', (): void => {
    const connection = createChatterConnectionController({ now: (): number => 100, logger });
    const first = fakeClient(1);
    const replacement = fakeClient(2);
    connection.setClient(first);
    connection.markJoined(first);
    const target = connection.getSendTarget();
    expect(target).not.toBeNull();
    expect(connection.isCurrentSendTarget(target!)).toBe(true);

    connection.setClient(replacement);
    expect(connection.isCurrentSendTarget(target!)).toBe(false);
  });

  test('restores a degraded joined connection after pong', (): void => {
    const connection = createChatterConnectionController({ now: (): number => 100, logger });
    const current = fakeClient(1);
    connection.setClient(current);
    connection.markJoined(current);
    connection.transition('degraded');
    connection.markAcknowledgementFailure();
    connection.markPong();
    expect(connection.getSnapshot().state).toBe('ready');
    expect(connection.getSnapshot().consecutiveAcknowledgementFailures).toBe(0);
  });
});
