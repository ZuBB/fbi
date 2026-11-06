import { expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { extractMessageTypeSourceStringHandler } from '../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../04-detect-bot-message-type.handler.js';
import { createExtractMessageMeaningHandler } from '../08-extract-message-meaning.handler.js';

const runPipeline = async (
  message: string,
  occuredAt: string,
): Promise<MessageEventEnvelope> => {
  let event: MessageEventEnvelope = {
    messageId: 'event-status',
    occuredAt,
    originalEvent: {
      channel: `#${FISHING_BOT_NAME}`,
      tags: {},
      message,
      self: false,
    },
    transformedEvent: {
      author: FISHING_BOT_NAME,
      addressee: null,
      messageTypeString: null,
      messageType: null,
      message,
      meaning: null,
    },
  };
  for (const handler of [
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
    createExtractMessageMeaningHandler({
      goodsRepository: {} as GoodsRepository,
    }),
  ]) {
    event = (await handler.handle(event))!;
  }
  return event;
};

test.each<[string, string, string, string, number?]>([
  [
    'Штиль',
    '🌊 @gazdazubb, Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв',
    '2026-10-04T21:32:15.140Z',
    '2026-10-05T23:59:15.140Z',
    30,
  ],
  [
    'Штиль',
    '🌊 @gazdazubb, Штиль: Кулдаун рибалки -20%! Лови частіше! | Залишилось: 7г 4хв',
    '2026-11-06T16:55:25.925Z',
    '2026-11-06T23:59:25.925Z',
    20,
  ],
  // Chat lines the game sent; their emojis differ from the event's theme.
  [
    'Фестиваль врожаю',
    '🎃 @gazdazubb, Фестиваль врожаю: Овочі дозрівають удвічі швидше! Подвійний дроп насіння. | Залишилось: 47г 59хв',
    '2026-10-30T00:00:31.187Z',
    '2026-10-31T23:59:31.187Z',
    undefined,
  ],
  [
    'Фестиваль врожаю',
    '🎃 Нова подія: Фестиваль врожаю! Овочі дозрівають удвічі швидше! Подвійний дроп насіння. | Залишилось: 47г 30хв | !подія',
    '2026-10-30T00:29:30.436Z',
    '2026-10-31T23:59:30.436Z',
    undefined,
  ],
  [
    'Золота лихоманка',
    '⛏️✨ Золота лихоманка: Шахта дає подвійні ресурси! | 🥇gazdazubb(13) | Залишилось: 47г 8хв',
    '2026-10-04T21:32:15.140Z',
    '2026-10-06T20:40:15.140Z',
    undefined,
  ],
  [
    'Спокійний день',
    '☀️ @gazdazubb, Спокійний день: Без активних подій — просто гарний день для рибалки. | Залишилось: 47г 59хв',
    '2026-10-24T00:00:56.881Z',
    '2026-10-25T23:59:56.881Z',
    undefined,
  ],
])(
  'extracts the %s event through the processor pipeline',
  async (name, message, occuredAt, validTill, cooldownPercent) => {
    const event = await runPipeline(message, occuredAt);

    expect(event.transformedEvent.messageType).toBe(
      BotsMessageType.TWO_DAY_EVENT,
    );
    expect(event.transformedEvent.meaning).toEqual({
      objectType: 'two-day-event',
      state: {
        name,
        observedAt: occuredAt,
        validTill,
        ...(cooldownPercent === undefined ? {} : { cooldownPercent }),
      },
    });
  },
);
