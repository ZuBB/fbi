import { describe, expect, test } from 'bun:test';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { TmiClient } from '../chatter-types.js';
import { attachChatterClientListeners } from '../connection/chatter-client-listeners.js';
import { createChatterConnectionController } from '../connection/chatter-connection-controller.js';

type Listener = (payload: unknown) => void;

const createFakeClient = (): {
  client: TmiClient;
  emit: (event: string, payload: unknown) => void;
} => {
  const listeners = new Map<string, Listener>();
  const client = {
    connectionStatus: { generation: 1, state: 'ready' },
    on: (event: string, listener: Listener): void => {
      listeners.set(event, listener);
    },
    off: (): void => {},
  } as unknown as TmiClient;
  return {
    client,
    emit: (event, payload): void => listeners.get(event)?.(payload),
  };
};

const notice = (msgId: string, text: string): unknown => ({
  command: 'NOTICE',
  tags: { msgId },
  params: [text],
});

describe('Twitch refusals on a player connection', () => {
  test('reports notices that stop the account from sending', () => {
    const logger = createNoopLogger();
    const { client, emit } = createFakeClient();
    const connection = createChatterConnectionController({
      now: (): number => 0,
      logger: createNoopLogger(),
    });
    connection.setClient(client);
    const refusals: string[] = [];
    const notices: string[] = [];
    const timeouts: string[] = [];
    attachChatterClientListeners(client, {
      connection,
      expectedChannelLogin: 'homkasfishingbot',
      logger,
      connectionLogger: logger,
      handleMessage: async (): Promise<void> => {},
      recover: async (): Promise<void> => {},
      handleAuthenticationError: (): boolean => false,
      armWatchdog: (): void => {},
      handleRefusal: (reason: string): void => {
        refusals.push(reason);
      },
      handleTimeout: (message: string): void => {
        timeouts.push(message);
      },
      handleModeration: (): void => {},
      reportNotice: (reason: string): void => {
        notices.push(reason);
      },
      markRecoveryReady: (): void => {},
      wakeSender: (): void => {},
    });

    emit(
      'ircMessage',
      notice(
        'msg_requires_verified_phone_number',
        'A verified phone number is required to chat in this channel.',
      ),
    );
    emit('ircMessage', notice('msg_duplicate', 'Your message was not sent.'));
    emit(
      'ircMessage',
      notice('msg_timedout', 'You are timed out for 287 more seconds.'),
    );
    emit(
      'ircMessage',
      notice(
        'msg_rejected_mandatory',
        "Your message wasn't posted due to conflicts with the channel's moderation settings.",
      ),
    );
    emit('ircMessage', { command: 'PRIVMSG', tags: {}, params: ['hi'] });

    expect(refusals).toEqual(['msg_requires_verified_phone_number']);
    expect(notices).toEqual(['msg_duplicate', 'msg_rejected_mandatory']);
    // A timeout ends by itself, so it never counts as a refusal.
    expect(timeouts).toEqual(['You are timed out for 287 more seconds.']);
  });
});
