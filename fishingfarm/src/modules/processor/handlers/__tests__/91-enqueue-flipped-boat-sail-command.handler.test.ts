import { describe, expect, test } from 'bun:test';

import type { OutgoingMessagesRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  createEnqueueFlippedBoatSailCommandHandler,
  isFlippedBoatMessage,
} from '../91-enqueue-flipped-boat-sail-command.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  message = 'Хвиля перевернула човен @gazdazubb! Прибило до берега з 27 рибами (+9271💰) 🚣',
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-08T10:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: `🌊 ${message}`,
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🌊',
    messageType: null,
    message,
    meaning: null,
  },
});

describe('createEnqueueFlippedBoatSailCommandHandler', () => {
  test('detects flipped boat recovery messages by either marker', () => {
    expect(isFlippedBoatMessage('Хвиля перевернула човен @gazdazubb!')).toBe(true);
    expect(isFlippedBoatMessage('Прибило до берега з 27 рибами')).toBe(true);
    expect(isFlippedBoatMessage('зловив рибу 🚣27/110')).toBe(false);
  });

  test('queues sail command with top priority for configured player', async () => {
    const rows: Array<{ channel: string; message: string }> = [];
    const jobs: unknown[] = [];
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      outgoingMessagesRepository: {
        async createOutgoingMessage(row: { channel: string; message: string }) {
          rows.push(row);
          return rows.length;
        },
      } as unknown as OutgoingMessagesRepository,
      outgoingMessageQueue: {
        async add(name, data, options) {
          jobs.push({ name, data, options });
        },
      },
    });

    await handler.handle(createEnvelope());

    expect(rows.map((row) => row.message)).toEqual(['виплисти']);
    expect(jobs).toEqual([
      {
        name: 'send-outgoing-message',
        data: { outgoingMessageId: 1 },
        options: { jobId: 'flipped-boat-sail-message-1', priority: 1 },
      },
    ]);
  });

  test('ignores other players and unrelated messages', async () => {
    const rows: unknown[] = [];
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      outgoingMessagesRepository: {
        async createOutgoingMessage(row: unknown) {
          rows.push(row);
          return rows.length;
        },
      } as unknown as OutgoingMessagesRepository,
      outgoingMessageQueue: {
        async add() {},
      },
    });

    await handler.handle(createEnvelope(undefined, '@someoneelse'));
    await handler.handle(createEnvelope('зловив рибу 🚣27/110'));

    expect(rows).toEqual([]);
  });
});
