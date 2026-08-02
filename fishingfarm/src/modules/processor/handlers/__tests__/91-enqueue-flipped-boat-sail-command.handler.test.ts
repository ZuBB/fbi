import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createEnqueueFlippedBoatSailCommandHandler } from '../91-enqueueing/enqueue-flipped-boat-sail-command.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  addressee = '@gazdazubb',
  messageType: BotsMessageType | null = BotsMessageType.PUSHED_TO_SHORE,
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-08T10:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message:
      '🌊 Хвиля перевернула човен @gazdazubb! Прибило до берега з 27 рибами (+9271💰) 🚣',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🌊',
    messageType,
    message:
      'Хвиля перевернула човен @gazdazubb! Прибило до берега з 27 рибами (+9271💰) 🚣',
    meaning: null,
  },
});

describe('createEnqueueFlippedBoatSailCommandHandler', () => {
  test('queues sail command with top priority for configured player', async () => {
    const messages: string[] = [];
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      scheduler: {
        urgent: {
          prependMessageToHead(message: string) {
            messages.push(message);
          },
        },
        timed: {
          scheduleMessageAfterSeconds(
            message: string,
            _seconds: number,
            _callback: () => void,
          ) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(createEnvelope());

    expect(messages).toEqual([
      commands[FishingCommands.SAIL].text,
      commands[FishingCommands.FISHING].text,
    ]);
  });

  test('ignores other players and unrelated messages', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      scheduler: {
        urgent: {
          prependMessageToHead(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(createEnvelope('@someoneelse'));
    await handler.handle(createEnvelope('@gazdazubb', null));

    expect(messages).toEqual([]);
  });
});
