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
    messageId: 'xp-fixture',
    occuredAt: '2026-11-20T12:00:00.000Z',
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
    '🏆 @dusk_rue, 1,000 риб! ТИСЯЧНИК! +10000💰 +2000xp',
    BotsMessageType.FISH_COUNT_MILESTONE,
  ],
  [
    '🏆 @dusk_rue, 10 риб спіймано! Гарний початок! +200💰 +50xp',
    BotsMessageType.FISH_COUNT_MILESTONE,
  ],
  [
    '🏆 @ortusss, 10 fish caught! Good start! +200💰 +50xp',
    BotsMessageType.FISH_COUNT_MILESTONE,
  ],
  [
    '🏆 @thirdfile отримав досягнення 🦑Воїн! +500💰 🎉',
    BotsMessageType.ACHIEVEMENTS,
  ],
  [
    '🏆 @linenmornings отримав досягнення ⛏️Геолог! +2000💰 🎉 | +10% рідкісних на 2г',
    BotsMessageType.ACHIEVEMENTS,
  ],
  [
    '🏆 @gazdazubb отримав досягнення 🌿Мудрець! +12000💰 🎉 | 2x XP на 24г',
    BotsMessageType.ACHIEVEMENTS,
  ],
  [
    '🏆 @andrew_ochych earned achievement ⛵Sailor! +50💰 🎉',
    BotsMessageType.ACHIEVEMENTS,
  ],
  [
    '🏆 @dusk_rue: 🎣Майстер(500🐟) 💎Цінитель(150💎) ⛵Капітан(50⛵) ⛏️Бурильник(75⛏️) 🌿Друїд(75🌿) 🧪Зіллєвар(10🧪) 🦑Воїн(5💀) 📜Оповідач(1📜) 💰Магнат(500k💰)',
    BotsMessageType.ACHIEVEMENTS_LIST,
  ],
  [
    '🌟 @dusk_rue виконав свою частку тижневого квесту! !тиждень щоб забрати',
    BotsMessageType.WEEKLY_QUEST_SHARE_DONE,
  ],
  [
    '🌍🎁 @gazdazubb забрав нагороду тижневого квесту: +11286💰!',
    BotsMessageType.WEEKLY_QUEST_REWARD_CLAIMED,
  ],
  [
    '🌟 @gazdazubb ПРЕСТИЖ 12! ★★★★★★★★★★★★ 💸 Податок: -739,668🪶, залишилось 105,000🪶. Постійні бонуси: +48% хутро, +48% XP, +9% рідкісність, -40% кулдаун 🎉',
    BotsMessageType.PRESTIGE_BUMP,
  ],
  [
    '🏆🏆 Кубок тижня 🐟 Рибалка: 🥇 @gazdazubb — 4383 (+100000💰) | 🥈 @ortusss — 2100 (+50000💰) | 🥉 @kaktusoidka — 900 (+25000💰)',
    BotsMessageType.WEEKLY_CUP_RESULTS,
  ],
  [
    '🏆🏆 Кубок тижня ⛏️ Робота: 🥇 @ortusss — 2778 (+100000💰) | 🥈 @gazdazubb — 2059 (+50000💰)',
    BotsMessageType.WEEKLY_CUP_RESULTS,
  ],
  [
    '🏆 Кубок тижня: 🐟 🥇gazdazubb(4383) 🥈ortusss(2100) Ти:#1 | ⛏️ 🥇ortusss(2778) Ти:#2',
    BotsMessageType.WEEKLY_CUP_STATUS,
  ],
  [
    '🏆 🐟 Рибалка: 🥇 @thirdfile — 157 (+50000💰) | 🥈 @linenmornings — 142 (+25000💰) | 🥉 @gazdazubb — 138 (+10000💰)',
    BotsMessageType.DAILY_CUP_RESULTS,
  ],
  [
    '🏆 ⛏️ Робота: 🥇 @plainvale — 343 (+50000💰) | 🥈 @linenmornings — 339 (+25000💰)',
    BotsMessageType.DAILY_CUP_RESULTS,
  ],
  [
    '🏆 Турнір дня: 🐟 🥇gazdazubb(53) Ти:#1 | ⛏️ 🥇gazdazubb(161) Ти:#1 | x2: 🐟 Звичайна риба x2, ⚔️ Удар по босу x2',
    BotsMessageType.DAILY_CUP_MANUAL_STATUS,
  ],
  [
    '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! Гільдія +500 XP.',
    BotsMessageType.GUILD_RAID_WON,
  ],
  [
    '🌟⭐ @gazdazubb ПОКРАЩЕНИЙ ПРЕСТИЖ 1! ⭐ | -1★ звичайного престижу | Бонуси: +6% хутро, +6% XP, +2% рідкісність | Відкрито: 🕳️ Безодня, нові зілля 🎉',
    BotsMessageType.EXTENDED_PRESTIGE_BUMP,
  ],
  [
    '📜✅ @dusk_rue, історія завершена [⭐⭐Середня]! +10,400🪶 +2600XP (x1.3)',
    BotsMessageType.BOTTLE_QUEST_COMPLETED,
  ],
  [
    '📜✅ @thirdfile виконав квест: Спіймай 3 Щуки! +350💰 +120xp 🎉',
    BotsMessageType.BOTTLE_QUEST_COMPLETED,
  ],
  [
    '📋✅ @dusk_rue виконав дейлі квест: Завершити сесію на галявині! +240💰 +36xp 🎉',
    BotsMessageType.DAILY_QUEST_COMPLETED,
  ],
  [
    '🧓 Старий рибак підійшов до @dusk_rue: «Синку, тримай вудку під кутом 45°!» +18xp 📚',
    BotsMessageType.HINT_FROM_STRANGER,
  ],
  [
    '🧓 Дід-рибалка показав @dusk_rue секретний вузол! +24xp 🪢',
    BotsMessageType.HINT_FROM_STRANGER,
  ],
  [
    '🧓 Місцевий рибак розповів @dusk_rue де клює найкраще! +32xp 🗺️',
    BotsMessageType.HINT_FROM_STRANGER,
  ],
  [
    '⬆️ @dusk_rue досяг рівня 2 — Рибалка! 🎉',
    BotsMessageType.PLAYER_LEVELED_UP,
  ],
  [
    '@gazdazubb: ★23 ✦1 Lv.10 Бог рибалки (60677/58000xp) | 👑Герцог | 🎣 Вудка Посейдона',
    BotsMessageType.PROFILE,
  ],
  [
    '@dusk_rue: Lv.8 Гуру (12978/20000xp) | 🎣 Професійний спінінг | 🎒 🎩Рибальський капелюх',
    BotsMessageType.PROFILE,
  ],
  [
    '@gazdazubb: Lv.9 Легенда (39052/50000xp) | Вудка Посейдона | +30% улов | +13% рідкість | 🍹 бонус їжі/напоїв: +15% (287 хв) | загалом: +45% улов | 🐉 !вудка крафт — Вудка Левіафана (EP)',
    BotsMessageType.ROD_DETAILS,
  ],
  [
    '@dusk_rue: Lv.5 Майстер (2416/2500xp) | Карбонова вудка | +8% улов | +3% рідкість | наступна: Професійний спінінг (23000 хутро, +15% улов, +5% рідкість) — !вудка купити',
    BotsMessageType.ROD_DETAILS,
  ],
])('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});
