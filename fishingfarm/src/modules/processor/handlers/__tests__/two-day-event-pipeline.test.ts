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

test('extracts the addressed calm status through the processor pipeline', async () => {
  const message =
    '🌊 @gazdazubb, Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв';
  let event: MessageEventEnvelope = {
    messageId: 'calm-status',
    occuredAt: '2026-10-04T21:32:15.140Z',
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
  expect(event.transformedEvent.messageType).toBe(
    BotsMessageType.TWO_DAY_EVENT,
  );
  expect(event.transformedEvent.meaning).toEqual({
    objectType: 'two-day-event',
    state: {
      name: 'Штиль',
      observedAt: event.occuredAt,
      validTill: '2026-10-05T23:59:15.140Z',
    },
  });
});
