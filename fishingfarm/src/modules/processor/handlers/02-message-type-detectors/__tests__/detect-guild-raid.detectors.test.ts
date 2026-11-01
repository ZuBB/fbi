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
    messageId: 'guild-raid-fixture',
    occuredAt: '2026-10-31T23:15:54.290Z',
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

// Texts are copied from the raid recorded in production chat on 2026-10-31.
test.each([
  [
    '⚔️ Гільдія ⚔️ РибоАгроРейх починає рейд на 🗿 Морський Голем (тір 1)! Бій через 2 хвилин. Учасники: gazdazubb, papagelu, kaktusoidka, ortusss, linenmornings, plainvale, thirdfile',
    BotsMessageType.GUILD_RAID_SUMMONED,
  ],
  [
    '⚔️ РЕЙД ПОЧАВСЯ! 🗿 Морський Голем (тір 1) | HP: 15000 | Гільдія: ⚔️ РибоАгроРейх | Атакуйте: !атака',
    BotsMessageType.GUILD_RAID_STARTED,
  ],
  [
    '@linenmornings завдає 84 шкоди! 🗿 HP: 14916/15000',
    BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT,
  ],
  [
    '@gazdazubb завдає 257 шкоди! 🗿 HP: 0/15000',
    BotsMessageType.GUILD_RAID_BOSS_TOOK_HIT,
  ],
  [
    '@thirdfile, кулдаун! Зачекай 10с.',
    BotsMessageType.GUILD_RAID_ATTACK_COOLDOWN,
  ],
  [
    '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! Гільдія +500 XP.',
    BotsMessageType.GUILD_RAID_WON,
  ],
  [
    '@gazdazubb, потрібно мінімум 3 учасники для рейду (зараз 1).',
    BotsMessageType.NOT_ENOUGH_MEMBERS_FOR_RAID,
  ],
  // Guild info shares the raid's marker and must stay what it was.
  [
    '⚔️ РибоАгроРейх | Рівень 2 | XP: 5272/15000 | Банк: 24996500 | Учасники (7/10): gazdazubb, papagelu, kaktusoidka, ortusss, linenmornings, plainvale, thirdfile | Бонуси: +10% XP | Рейди сьогодні: 1/2',
    BotsMessageType.GUILD,
  ],
])('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});
