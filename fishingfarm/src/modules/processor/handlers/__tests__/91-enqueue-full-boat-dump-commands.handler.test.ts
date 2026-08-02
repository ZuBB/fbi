import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import {
  createEnqueueFullBoatDumpCommandsHandler,
  parseBoatLoad,
} from '../91-enqueueing/enqueue-full-boat-dump-commands.case.js';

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
    const messages: string[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
      scheduler: {
        urgent: {
          appendMessage(message: string) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(createEnvelope());

    expect(messages).toEqual([
      commands[FishingCommands.RETURN].text,
      commands[FishingCommands.SAIL].text,
    ]);
  });

  test('ignores partial boat loads and other players', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueFullBoatDumpCommandsHandler({
      scheduler: {
        urgent: {
          appendMessage(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(
      createEnvelope('зловив 🐱 Нічний сомик! 🚣21/110 ⏳00:14'),
    );
    await handler.handle(createEnvelope(undefined, '@someoneelse'));

    expect(messages).toEqual([]);
  });
});
