import { describe, expect, test } from 'bun:test';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { TmiClient } from '../chatter-types.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';

const logger = createNoopLogger();
const fakeClient = (generation: number): TmiClient =>
  ({
    connectionStatus: { generation, state: 'ready' },
  }) as TmiClient;

describe('ChatterConnectionController', (): void => {
  test('only exposes a current joined client as a send target', (): void => {
    const connection = createChatterConnectionController({
      now: (): number => 100,
      logger,
    });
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
    const connection = createChatterConnectionController({
      now: (): number => 100,
      logger,
    });
    const current = fakeClient(1);
    connection.setClient(current);
    connection.markJoined(current);
    connection.transition('degraded');
    connection.markAcknowledgementFailure();
    connection.markPong();
    expect(connection.getSnapshot().state).toBe('ready');
    expect(connection.getSnapshot().consecutiveAcknowledgementFailures).toBe(0);
  });

  test('keeps sending on a degraded joined connection', (): void => {
    const connection = createChatterConnectionController({
      now: (): number => 100,
      logger,
    });
    const current = fakeClient(1);
    connection.setClient(current);
    connection.markJoined(current);
    connection.transition('degraded');

    const target = connection.getSendTarget();

    expect(target).not.toBeNull();
    expect(connection.isCurrentSendTarget(target!)).toBe(true);

    connection.transition('recovering');
    expect(connection.getSendTarget()).toBeNull();
  });
});
