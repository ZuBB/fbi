import { expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';
import { filterOutMessageHandler } from '../../00-filter-out-message.handler.js';
import { extractMessageTypeSourceStringHandler } from '../../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../../04-detect-bot-message-type.handler.js';

const detect = async (raw: string): Promise<BotsMessageType | null> => {
  let event: MessageEventEnvelope | null = {
    messageId: 'reply-fixture',
    occuredAt: '2026-10-19T12:00:00.000Z',
    originalEvent: {
      channel: `#${FISHING_BOT_NAME}`,
      tags: {},
      message: raw,
      self: false,
    },
    transformedEvent: {
      author: FISHING_BOT_NAME,
      addressee: null,
      messageTypeString: null,
      messageType: null,
      message: raw,
      meaning: null,
    },
  };

  for (const handler of [
    filterOutMessageHandler,
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
  ]) {
    event = event ? await handler.handle(event) : null;
  }

  return event?.transformedEvent.messageType ?? null;
};

// Texts are copied from recorded production chat.
test.each([
  [
    '@gazdazubb, ти зараз в шахті ⛏️! Зачекай поки повернешся',
    BotsMessageType.STILL_BUSY_WITH_MINING,
  ],
  [
    '@gazdazubb, ти зараз в шахті! Зачекай поки повернешся',
    BotsMessageType.STILL_BUSY_WITH_MINING,
  ],
  [
    '@gazdazubb, ти зараз в галявині! Зачекай поки повернешся',
    BotsMessageType.STILL_BUSY_WITH_GATHERING,
  ],
  [
    '@gazdazubb, ти зараз збираєш 🌿! Зачекай поки повернешся',
    BotsMessageType.STILL_BUSY_WITH_GATHERING,
  ],
  [
    '@gazdazubb, ти вже в шахті! ~79 хв залишилось ⛏️',
    BotsMessageType.ALREADY_MINING,
  ],
  [
    '@gazdazubb, ти вже на галявині! ~0 хв залишилось 🌿',
    BotsMessageType.ALREADY_GATHERING,
  ],
  [
    '@gazdazubb, ти вже на воді! Лови рибу або !повернутись 🚣',
    BotsMessageType.ALREADY_ON_WATER,
  ],
  [
    '🛳️ @gazdazubb виплив! Галеон (110 риб) | !рибалка ловити, !повернутись здати 🎣',
    BotsMessageType.BOAT_LEFT_MARINA,
  ],
  [
    '🪵 @gazdazubb виплив! Плотик (10 риб) | !рибалка ловити, !повернутись здати 🎣',
    BotsMessageType.BOAT_LEFT_MARINA,
  ],
  [
    '@gazdazubb, вудка ще сохне! Зачекай 1хв 16с 🎣',
    BotsMessageType.ROD_NOT_READY,
  ],
  ['@gazdazubb, вудка ще сохне! Зачекай 28с 🎣', BotsMessageType.ROD_NOT_READY],
  ['🚣 @gazdazubb здав 37 риб → +12788💰', BotsMessageType.END_FISHING],
  [
    '🚣 @gazdazubb повернувся з порожнім човном! Наступного разу пощастить 😅',
    BotsMessageType.RETURN_FROM_FISHING,
  ],
  [
    '@gazdazubb, ти не на воді! Напиши !виплисти 🚣',
    BotsMessageType.ACTION_REQUIRES_SAILING,
  ],
  [
    '@gazdazubb, спочатку повернись на берег! 🚣',
    BotsMessageType.ACTION_REQUIRES_SHORE,
  ],
  [
    '@gazdazubb, немає знайдених позицій! Спочатку !розвідка',
    BotsMessageType.NO_SCOUTED_POSITION,
  ],
  [
    '🌿 @gazdazubb пішов на галявину на 5 хв 🌲',
    BotsMessageType.GATHERING_STARTED,
  ],
  ['⛏️ @gazdazubb пішов у шахту на 5 хв 🪨', BotsMessageType.MINING_STARTED],
  [
    '@gazdazubb, серп відпочиває! Зачекай 1хв 48с ⏳🌿',
    BotsMessageType.GATHERING_NOT_READY,
  ],
  [
    '@gazdazubb, лопата відпочиває! Зачекай 3хв 3с ⏳🪏',
    BotsMessageType.MINING_NOT_READY,
  ],
  [
    '@gazdazubb, зачекай 4хв 44с перед наступною розвідкою!',
    BotsMessageType.INTELLIGENCE_NOT_READY,
  ],
  [
    '🗺️ @gazdazubb знайшов ❄️ Крижане джерело (-15% кулдаун)! Напиши !пересунутись щоб перейти (3 хв)',
    BotsMessageType.INTELLIGENCE_RESULT,
  ],
  [
    '⚓ @gazdazubb переміщується на 💧 Мілководдя (+3% рідкісність)! Бонус активний!',
    BotsMessageType.REPOSITION,
  ],
  [
    '💰 @ortusss продав на базар 🪻Лаванда x5 за 540💰 (108💰/шт)',
    BotsMessageType.GOODS_SOLD,
  ],
  [
    '💰 @gazdazubb продав на базар 🪸Коралова ягода x5 за 750💰 (150💰/шт)',
    BotsMessageType.GOODS_SOLD,
  ],
  [
    '💰 @gazdazubb: 105000 хутро (зароблено: 47216658, витрачено: 53137367)',
    BotsMessageType.FUR_BALANCE,
  ],
  [
    '💰 @ortusss: 0 хутро (зароблено: 5, витрачено: 5)',
    BotsMessageType.FUR_BALANCE,
  ],
  ['@gazdazubb, невідомий товар!', BotsMessageType.GOODS_UNKNOWN],
  ['@papagelu, у вас немає цього товару!', BotsMessageType.GOODS_NOT_OWNED],
  ['@papagelu, у вас тільки 1 шт!', BotsMessageType.GOODS_NOT_ENOUGH],
  ['@papagelu, у вас тільки 12 шт!', BotsMessageType.GOODS_NOT_ENOUGH],
] as const)('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});
