import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createEnqueueStateRefreshHandler } from '../91-enqueueing/enqueue-state-refresh.case.js';

const event = (
  messageType: BotsMessageType,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-29T08:58:57.675Z',
  originalEvent: {} as MessageEventEnvelope['originalEvent'],
  transformedEvent: {
    addressee,
    author: 'homkasfishingbot',
    meaning: null,
    message: 'покращив човен до рівня 2 — 🚣 Баркас! Ємність: 35 🎉',
    messageType,
    messageTypeString: '⬆️🚢',
  },
});

describe('enqueue state refresh', () => {
  test('requests authoritative boat details after a boat upgrade', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueStateRefreshHandler({
      scheduler: {
        urgent: {
          appendMessage(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(event(BotsMessageType.BOAT_IMPROVED));

    expect(messages).toEqual(['човен']);
  });

  test('does not refresh buffs for another player boat upgrade', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueStateRefreshHandler({
      scheduler: {
        urgent: {
          appendMessage(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(event(BotsMessageType.BOAT_IMPROVED, '@someone-else'));

    expect(messages).toEqual([]);
  });

  test('refreshes boat and equipment buffs after a prestige bump', async () => {
    const messages: unknown[] = [];
    const handler = createEnqueueStateRefreshHandler({
      scheduler: {
        urgent: {
          appendMessage(message: unknown) {
            messages.push(message);
          },
        },
      } as unknown as MessageScheduler,
    });

    await handler.handle(event(BotsMessageType.PRESTIGE_BUMP));

    expect(messages).toEqual(['човен', 'бафивсе']);
  });
});
