import { describe, expect, test } from 'bun:test';

import { Channel } from '@tmi.js/chat';

import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';
import { createIncomingMessageHandler } from '../incoming/incoming-message-handler.js';

const logger = createNoopLogger();
const client = { connectionStatus: { generation: 3 } } as TmiClient;
const event = (id: string, login = 'viewer'): MessageEvent => ({
  channel: new Channel('1', 'channel'),
  tags: {},
  message: { id, text: 'hello' },
  user: { login, display: login },
});

describe('IncomingMessageHandler', (): void => {
  test('a connection that does not read chat only tracks activity', async (): Promise<void> => {
    let inboundCount = 0;
    const handler = createIncomingMessageHandler({
      readsChat: false,
      queue: {
        add: async (): Promise<never> => {
          throw new Error('must not enqueue');
        },
        close: async (): Promise<void> => {},
      },
      logger,
      senderUsername: 'teammate_one',
      dedupeLimit: 10,
      onInbound: (): void => {
        inboundCount++;
      },
      transcript: {
        write(): void {
          throw new Error('must not write the transcript');
        },
      },
    });

    await handler.handle(client, event('one'));

    expect(inboundCount).toBe(1);
  });

  test('tracks activity, queues own messages flagged as self, and skips duplicates', async (): Promise<void> => {
    const queued: unknown[] = [];
    const jobOptions: unknown[] = [];
    let inboundCount = 0;
    let closeCount = 0;
    const transcript: MessageEvent[] = [];
    const handler = createIncomingMessageHandler({
      readsChat: true,
      queue: {
        add: async (
          _name: string,
          value: unknown,
          options: unknown,
        ): Promise<void> => {
          queued.push(value);
          jobOptions.push(options);
        },
        close: async (): Promise<void> => {
          closeCount++;
        },
      } as never,
      logger,
      senderUsername: 'sender',
      dedupeLimit: 10,
      onInbound: (): void => {
        inboundCount++;
      },
      transcript: {
        write(value): void {
          transcript.push(value);
        },
      },
    });

    await handler.handle(client, event('self', 'SENDER'));
    await handler.handle(client, event('one'));
    await handler.handle(client, event('one'));
    await handler.stop();

    expect(inboundCount).toBe(3);
    expect(transcript).toHaveLength(3);
    expect(queued).toHaveLength(2);
    expect(queued[0]).toMatchObject({ self: true });
    expect(queued[1]).toMatchObject({ self: false });
    expect(jobOptions).toEqual([{ jobId: 'self' }, { jobId: 'one' }]);
    expect(closeCount).toBe(1);
  });
});
