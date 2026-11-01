import { expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';
import {
  achievementsReply,
  AQUARIUM_PARTS,
  aquariumSummary,
} from '../../../testing/fish-chat-lines.js';
import { filterOutMessageHandler } from '../../00-filter-out-message.handler.js';
import { extractMessageTypeSourceStringHandler } from '../../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../../04-detect-bot-message-type.handler.js';

const detect = async (raw: string): Promise<BotsMessageType | null> => {
  let event: MessageEventEnvelope | null = {
    messageId: 'fish-fixture',
    occuredAt: '2026-11-01T12:00:00.000Z',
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
  [achievementsReply('gazdazubb'), BotsMessageType.ACHIEVEMENTS_LIST],
  [
    '🏆 @thirdfile: 🎣Вправний(100🐟) 💎Збирач(50💎) ⛵Матрос(1⛵) ⛏️Геолог(200⛏️) 🌿Відьмак(200🌿) 🦑Боєць(1💀) 💰Магнат(500k💰)',
    BotsMessageType.ACHIEVEMENTS_LIST,
  ],
  [
    '🏆 @kaktusoidka отримав досягнення 🌿Відьмак! +2000💰 🎉 | +10% рідкісних на 2г',
    BotsMessageType.ACHIEVEMENTS,
  ],
  [aquariumSummary('gazdazubb'), BotsMessageType.AQUARIUM],
  ...AQUARIUM_PARTS.map((part): [string, BotsMessageType] => [
    part,
    BotsMessageType.AQUARIUM_PART,
  ]),
  [
    '🐠 @gazdazubb НОВИЙ ВИД для акваріуму: 🌴 Мангровий Бичок! (40/69) 🏛️',
    BotsMessageType.NEW_SPECIES_CAUGHT,
  ],
  [
    '🎣 @thirdfile зловив ✨ Зоряний окунь! +681 хутро! Рідкісна риба! 🌟 (+46xp) 🪱 ⏳04:00',
    BotsMessageType.CAUGHT_FISH_RARE,
  ],
  [
    '🎣✨ @gazdazubb ЗЛОВИВ 🐉 Дракон Рифів!!! +7383 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+524xp) 🚣2/80 🪱 ⏳10:25',
    BotsMessageType.CAUGHT_FISH_LEGENDARY,
  ],
])('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});
