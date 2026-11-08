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
    messageId: 'sea-monster-fixture',
    occuredAt: '2026-10-31T19:00:00.000Z',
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

// Texts are copied from recorded production chat, July to October 2026.
test.each([
  [
    '🐙 Гігантський Восьминіг АТАКУЄ! HP: 3000 | У вас 5 хвилин! Пишіть !атака ⚔️',
    BotsMessageType.SEA_MONSTER,
  ],
  [
    '🦈 Акула-Мегалодон АТАКУЄ! HP: 7500 | У вас 5 хвилин! Пишіть !атака ⚔️',
    BotsMessageType.SEA_MONSTER,
  ],
  [
    '🐉 Морський Змій АТАКУЄ! HP: 12500 | У вас 5 хвилин! Пишіть !атака ⚔️',
    BotsMessageType.SEA_MONSTER,
  ],
  [
    '🦑 Кракен АТАКУЄ! HP: 25000 | У вас 5 хвилин! Пишіть !атака ⚔️',
    BotsMessageType.SEA_MONSTER,
  ],
  [
    '⚔️ @gazdazubb атакує 🐙 на 311 шкоди! HP: 2689/3000 (90%)',
    BotsMessageType.SEA_MONSTER_TOOK_HIT,
  ],
  [
    '🐙 Гігантський Восьминіг ПЕРЕМОЖЕНИЙ! 🎉 Учасники (2) отримали по 800💰! Топ: @gazdazubb: 2477шк | @thirdfile: 523шк',
    BotsMessageType.SEA_MONSTER_DEFEATED,
  ],
  [
    '🦈 Акула-Мегалодон ПЕРЕМОЖЕНИЙ! 🎉 Учасники (2) отримали по 2500💰! Топ: @iijiactujiih: 5096шк | @ortusss: 1221шк',
    BotsMessageType.SEA_MONSTER_DEFEATED,
  ],
  [
    '🐙 Гігантський Восьминіг ВТІК! 0% шкоди 💀',
    BotsMessageType.SEA_MONSTER_FLED,
  ],
  [
    '🐉 Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀',
    BotsMessageType.SEA_MONSTER_FLED,
  ],
  [
    '@gazdazubb, кулдаун атаки! 10с ⏳',
    BotsMessageType.SEA_MONSTER_ATTACK_COOLDOWN,
  ],
  ['@gazdazubb, зараз немає боса!', BotsMessageType.SEA_MONSTER_ABSENT],
  [
    '@gazdazubb, бос атакує! Не можна повернутись поки бос активний! !атака ⚔️',
    BotsMessageType.SEA_MONSTER_BLOCKS_RETURN,
  ],
  [
    '⛏️ @thirdfile повернувся з шахти достроково! Отримав половину: +30💰 | 🪨камінь x1',
    BotsMessageType.MINING_RETURNED,
  ],
  [
    '🌿 @thirdfile повернувся з галявини достроково! Отримав половину: +64💰 | 🍀чотирилисник x1',
    BotsMessageType.GATHERING_RETURNED,
  ],
])('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});
