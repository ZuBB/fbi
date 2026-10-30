import { describe, expect, test } from 'bun:test';

import { CommandTimeoutError } from '@tmi.js/chat';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type {
  ClaimedSchedulerMessage,
  MessageScheduler,
} from '../../scheduler/index.js';
import type { TmiClient } from '../chatter-types.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';
import { handleDeliveryError } from '../sender/delivery-error-handler.js';

type Call = [method: string, error: string, duplicate?: boolean];

const MESSAGE: ClaimedSchedulerMessage = {
  id: 'out:1',
  channel: 'homkasfishingbot',
  message: 'виплисти',
  skipCommandSending: false,
  source: 'urgent',
  attemptCount: 2,
  resend: true,
};

const route = (error: unknown): Call[] => {
  const calls: Call[] = [];
  const scheduler = {
    markUnconfirmed: (_: unknown, message: string): number =>
      calls.push(['markUnconfirmed', message]),
    markFailed: (_: unknown, message: string, duplicate?: boolean): number =>
      calls.push(['markFailed', message, duplicate]),
  } as unknown as MessageScheduler;
  const client = {
    connectionStatus: { generation: 1, state: 'ready', lastInboundAt: 100 },
    keepalive: { pingIntervalSeconds: 15, pingTimeoutSeconds: 10 },
  } as unknown as TmiClient;
  const connection = createChatterConnectionController({
    now: (): number => 100,
    logger: createNoopLogger(),
  });
  connection.setClient(client);
  connection.markJoined(client);

  handleDeliveryError(
    error,
    MESSAGE,
    { client, generation: 1 },
    {
      scheduler,
      connection,
      logger: createNoopLogger(),
      now: (): number => 100,
      recover: async (): Promise<void> => {},
    },
  );

  return calls;
};

describe('handleDeliveryError', () => {
  test('leaves a missing confirmation to the scheduler as unconfirmed', () => {
    const error = new CommandTimeoutError(
      'USERSTATE',
      '#homkasfishingbot',
      1,
      5000,
    );

    expect(route(error)).toEqual([['markUnconfirmed', error.message]]);
  });

  test('reports a duplicate refusal as a duplicate', () => {
    const error = new Error('Message dropped: msg_duplicate', {
      cause: { reason: 'msg_duplicate' },
    });

    expect(route(error)).toEqual([['markFailed', error.message, true]]);
  });

  test('reports any other refusal as an ordinary failure', () => {
    const error = new Error('Message dropped: msg_ratelimit', {
      cause: { reason: 'msg_ratelimit' },
    });

    expect(route(error)).toEqual([['markFailed', error.message, false]]);
  });
});
