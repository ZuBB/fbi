import { describe, expect, test } from 'bun:test';
import { Channel } from '@tmi.js/chat';

import type { LoggerInstance } from '../../../shared/index.js';
import { createIncomingMessageHandler } from '../incoming/incoming-message-handler.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';

const logger = { info(): void {}, warn(): void {}, error(): void {} } as LoggerInstance;
const client = { connectionStatus: { generation: 3 } } as TmiClient;
const event = (id: string, login = 'viewer'): MessageEvent => ({
  channel: new Channel('1', 'channel'), tags: {}, message: { id, text: 'hello' },
  user: { login, display: login },
});

describe('IncomingMessageHandler', (): void => {
  test('tracks activity but queues neither self messages nor duplicates', async (): Promise<void> => {
    const queued: unknown[] = [];
    let inboundCount = 0;
    let closeCount = 0;
    const handler = createIncomingMessageHandler({
      queue: {
        add: async (_name: string, value: unknown): Promise<void> => { queued.push(value); },
        close: async (): Promise<void> => { closeCount++; },
      } as never,
      logger, messageLogger: logger, senderUsername: 'sender', dedupeLimit: 10,
      onInbound: (): void => { inboundCount++; },
    });

    await handler.handle(client, event('self', 'SENDER'));
    await handler.handle(client, event('one'));
    await handler.handle(client, event('one'));
    await handler.stop();

    expect(inboundCount).toBe(3);
    expect(queued).toHaveLength(1);
    expect(closeCount).toBe(1);
  });
});
