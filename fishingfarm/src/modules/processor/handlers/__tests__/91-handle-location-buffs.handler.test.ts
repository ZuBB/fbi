import { describe, expect, test } from 'bun:test';

import type { BuffsRepository } from '../../../../infra/db/index.js';
import { SocialCommands, commands as socialCommands } from '../../../../shared/protocol/commands/social.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createHandleLocationBuffsHandler } from '../91-handle-location-buffs.handler.js';

describe('createHandleLocationBuffsHandler', () => {
  test('ends location buffs when the configured player is pushed to shore', async () => {
    const endedAt: string[] = [];
    const handler = createHandleLocationBuffsHandler({
      buffsRepository: {
        endLocation: (at: string) => endedAt.push(at),
      } as unknown as BuffsRepository,
      scheduler: {} as MessageScheduler,
    });

    await handler.handle({
      occuredAt: '2026-07-12T10:30:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.PUSHED_TO_SHORE,
      },
    } as unknown as MessageEventEnvelope);

    expect(endedAt).toEqual(['2026-07-12T10:30:00.000Z']);
  });

  test('queues relocation text from the shared social command definition', async () => {
    const messages: string[] = [];
    const handler = createHandleLocationBuffsHandler({
      buffsRepository: {
        getLocationState: () => ({ kind: 'none', buffs: [] }),
      } as unknown as BuffsRepository,
      scheduler: {
        urgent: {
          prependMessageToHead: (message: string) => messages.push(message),
        },
      } as unknown as MessageScheduler,
    });
    const event = {
      occuredAt: '2026-07-12T10:00:00.000Z',
      transformedEvent: {
        addressee: '@gazdazubb',
        messageType: BotsMessageType.INTELLIGENCE_RESULT,
        meaning: {
          objectType: BotsMessageType.INTELLIGENCE_RESULT,
          state: {
            spotName: 'Крижане джерело',
            spotEmoji: '❄️',
            buffs: [{ type: 'cooldown', value: 15 }],
            seed: null,
          },
        },
      },
    } as unknown as MessageEventEnvelope;

    await handler.handle(event);

    expect(messages).toEqual([socialCommands[SocialCommands.RELOCATE].text]);
  });
});
