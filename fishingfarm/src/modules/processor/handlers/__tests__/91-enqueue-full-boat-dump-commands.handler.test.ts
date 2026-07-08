import { describe, expect, test } from 'bun:test';

import type { OutgoingMessagesRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  createEnqueueFullBoatDumpCommandsHandler,
  parseBoatLoad,
} from '../91-enqueue-full-boat-dump-commands.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  message = 'зловив 🐱 Нічний сомик! +1029 хутро! Рідкісна риба! 🌟 (+84xp) 🚣110/110 🪱 ⏳00:14',
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-07T01:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: `🎣 ${addressee} ${message}`,
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🎣',
    messageType: null,
    message,
    meaning: null,
  },
});

describe('createEnqueueFullBoatDumpCommandsHandler', () => {
  test('parses boat load', () => {
    expect(parseBoatLoad('зловив щось 🚣21/110 ⏳00:14')).toEqual({
      current: 21,
      max: 110,
    });
  });

  test('queues return and sail commands with top priority when boat is full', async () => {
    const rows: Array<{ channel: string; message: string }> = [];
    const jobs: unknown[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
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

    expect(rows.map((row) => row.message)).toEqual(['повернутись', 'виплисти']);
    expect(jobs).toEqual([
      {
        name: 'send-outgoing-message',
        data: { outgoingMessageId: 1 },
        options: { jobId: 'full-boat-dump-message-1-1', priority: 1 },
      },
      {
        name: 'send-outgoing-message',
        data: { outgoingMessageId: 2 },
        options: { jobId: 'full-boat-dump-message-1-2', priority: 1 },
      },
    ]);
  });

  test('ignores partial boat loads and other players', async () => {
    const rows: unknown[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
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

    await handler.handle(createEnvelope('зловив 🐱 Нічний сомик! 🚣21/110 ⏳00:14'));
    await handler.handle(createEnvelope(undefined, '@someoneelse'));

    expect(rows).toEqual([]);
  });
});
