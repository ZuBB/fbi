import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createEnqueueFullBoatDumpCommandsHandler } from '../91-enqueueing/enqueue-full-boat-dump-commands.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  currentBoatLoad = 110,
  boatCapacity = 110,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-07T01:04:47.016Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: '',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🎣',
    messageType: BotsMessageType.CAUGHT_FISH_RARE,
    message:
      `зловив 🐟 Карась! +294 хутро (+17xp) 📈x1.5 ` +
      `🚣${currentBoatLoad}/${boatCapacity} ⏳17:01`,
    meaning: {
      objectType: BotsMessageType.CAUGHT_FISH,
      state: { currentBoatLoad, boatCapacity },
    },
  },
});

describe('createEnqueueFullBoatDumpCommandsHandler', () => {
  test('queues only return until the game confirms arrival at shore', async () => {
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

    expect(messages).toEqual([commands[FishingCommands.RETURN].text]);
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

    await handler.handle(createEnvelope(109, 110));
    await handler.handle(createEnvelope(110, 110, '@someoneelse'));

    expect(messages).toEqual([]);
  });
});
