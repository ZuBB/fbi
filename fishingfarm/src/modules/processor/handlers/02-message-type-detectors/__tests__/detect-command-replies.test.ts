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
  [
    '🎁 @gazdazubb отримав щоденний бонус: +124 хутро! Серія: 🔥🔥 2/30 (x1.1)',
    BotsMessageType.DAILY_BONUS,
  ],
  [
    '🎁 @gazdazubb отримав щоденний бонус: +10504 хутро! Серія: 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 30/30 (x4.0) | 🏆 БОНУС +10000💰! 🎆🎆🎆 СУПЕР-БОНУС! Новий цикл завтра!',
    BotsMessageType.DAILY_BONUS,
  ],
  [
    '@gazdazubb, ти вже отримав бонус сьогодні! Приходь завтра 🌅',
    BotsMessageType.DAILY_BONUS_ALREADY_CLAIMED,
  ],
  ['🌙 @gazdazubb загадав бажання місяцю… +68💰!', BotsMessageType.WISH_MADE],
  [
    '🌙 @gazdazubb загадав бажання місяцю… 🎉 ДЖЕКПОТ! +1487💰!',
    BotsMessageType.WISH_MADE,
  ],
  [
    '🌙 @kaktusoidka загадав бажання місяцю… ✨ +15% хутро на 30 хв!',
    BotsMessageType.WISH_MADE,
  ],
  [
    '🌙 @gazdazubb загадав бажання місяцю… 🐾 дрібноскачка став щасливішим! (+31 щастя)',
    BotsMessageType.WISH_MADE,
  ],
  [
    '🌙 @ortusss загадав бажання місяцю… Хвилі занесли твоє бажання далеко в море 🌊',
    BotsMessageType.WISH_MADE,
  ],
  [
    '🌙 @gazdazubb, ти вже загадував бажання сьогодні. Повертайся завтра! ✨',
    BotsMessageType.WISH_ALREADY_MADE,
  ],
  [
    "📋 Дейлі квести: 1. Спіймай епічну рибу (360💰) | 2. Видобути 10 каменю (480💰) | 3. Накопати 3 черв'яки (210💰) — !дейлі <номер>",
    BotsMessageType.DAILY_QUEST_OPTIONS,
  ],
  [
    '📋 @gazdazubb взяв дейлі квест: Спіймай 5 риб! Нагорода: 300💰',
    BotsMessageType.DAILY_QUEST_CONFIRMED,
  ],
  [
    '📋 @gazdazubb: Спіймай 8 риб — 1/8 (відмінити: !дейлі відмінити)',
    BotsMessageType.DAILY_QUEST_STATUS,
  ],
  [
    '📋✅ @papagelu виконав дейлі квест: Видобути 10 каменю! +480💰 +40xp 🎉',
    BotsMessageType.DAILY_QUEST_COMPLETED,
  ],
  [
    '@gazdazubb, ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅',
    BotsMessageType.DAILY_QUEST_ALREADY_COMPLETED,
  ],
  [
    '❌ @plainvale відмінив дейлі квест. Можеш взяти інший — !дейлі',
    BotsMessageType.DAILY_QUEST_CANCELLED,
  ],
  [
    '@gazdazubb, у тебе немає активного квесту!',
    BotsMessageType.DAILY_QUEST_NOT_ACTIVE,
  ],
  [
    '❌ @gazdazubb відмінив квест з пляшки. Лови рибу — знайдеш нову! 🍾',
    BotsMessageType.BOTTLE_QUEST_CANCELLED,
  ],
  [
    '❌ @linenmornings, неправильно! Спробуй через 5 хвилин.',
    BotsMessageType.BOTTLE_QUEST_CANCELLED,
  ],
  [
    '⬆️🚢 @thirdfile покращив човен до рівня 2 — 🚣 Баркас! Ємність: 35 🎉',
    BotsMessageType.BOAT_IMPROVED,
  ],
  [
    '⬆️🚢 @thirdfile покращив човен до рівня 5 — 🛳️ Галеон! Ємність: 110 🎉',
    BotsMessageType.BOAT_IMPROVED,
  ],
  [
    '@thirdfile, не можна покращувати човен у морі! Спочатку !повернутись 🚣',
    BotsMessageType.ACTION_REQUIRES_SHORE,
  ],
  [
    '@gazdazubb, Потрібен рівень рибака 8!',
    BotsMessageType.FISHER_LEVEL_REQUIRED,
  ],
  [
    '@dusk_rue, Не вистачає ресурсів! 🪵дерево: 0/40, 💎бурштин: 0/3',
    BotsMessageType.UPGRADE_RESOURCES_MISSING,
  ],
  [
    '@kaktusoidka, Не вистачає ресурсів! 🪵дерево: 59/150',
    BotsMessageType.UPGRADE_RESOURCES_MISSING,
  ],
  [
    '@thirdfile, Твій човен вже максимального рівня! 🏴‍☠️',
    BotsMessageType.BOAT_AT_MAX_LEVEL,
  ],
  [
    '💎 @papagelu, депозит (макс 500,000🪶): !вклад <сума> — 3% за 10г (можна зняти) | !вклад <сума> лок — 5% за 10г (не можна зняти достроково)',
    BotsMessageType.BANK_DEPOSIT,
  ],
  [
    '💎 @plainvale вклав 🔒 150000💰 під 5% на 10г → 157500💰',
    BotsMessageType.BANK_DEPOSIT,
  ],
  [
    '💎 @linenmornings, 🔒 400000→420000💰 (5%) ⏱️3г 2хв',
    BotsMessageType.BANK_DEPOSIT,
  ],
  [
    '💎 @papagelu, депозит дозрів! 499999→524999💰 | !вклад зняти',
    BotsMessageType.BANK_DEPOSIT,
  ],
  [
    '💎 @gazdazubb зняв депозит: +525000💰 (з відсотками!) | Баланс: 1308430💰',
    BotsMessageType.BANK_DEPOSIT,
  ],
  ['@thirdfile, у вас вже є депозит!', BotsMessageType.BANK_DEPOSIT_EXISTS],
  ['@ortusss, у вас немає депозиту!', BotsMessageType.BANK_NO_DEPOSIT],
  [
    '@gazdazubb, банк працює тільки на березі!',
    BotsMessageType.BANK_ONLY_ASHORE,
  ],
  [
    '@gazdazubb, зачекайте 2г 0хв після зняття вкладу!',
    BotsMessageType.BANK_WITHDRAWAL_COOLDOWN,
  ],
  [
    '@ortusss, зачекайте 26хв після зняття вкладу!',
    BotsMessageType.BANK_WITHDRAWAL_COOLDOWN,
  ],
  [
    '💰 @gazdazubb: 245201 хутро (зароблено: 55285746, витрачено: 61272054)',
    BotsMessageType.FUR_BALANCE,
  ],
  // Expedition replies. The '🗺️' ones would otherwise be read as scouting.
  [
    '🗺️ @gazdazubb, доступні експедиції: 🌴Джунглі (рів.10, 2г) | 🦇Печери (рів.11, 2г30хв) — !експедиція <назва>',
    BotsMessageType.EXPEDITION_LIST,
  ],
  [
    '🗺️ @gazdazubb вирушив в експедицію: 🦇Печери! Тривалість: 2г 30хв | !експедиція статус',
    BotsMessageType.EXPEDITION_STARTED,
  ],
  [
    '🗺️ @gazdazubb, експедиція до Руїни... Залишилось: 0г 8хв',
    BotsMessageType.EXPEDITION_IN_PROGRESS,
  ],
  [
    '🗺️ @gazdazubb, експедиція до Руїни завершена! Напиши !експедиція забрати щоб отримати лут 🎒',
    BotsMessageType.EXPEDITION_READY,
  ],
  [
    '🗺️ @gazdazubb, експедиція до Печери завершена! Здобич: 💠Печерний діамантx1 🪨Сталактитx1 💧Підземна водаx1',
    BotsMessageType.EXPEDITION_LOOT,
  ],
  [
    '🗺️ @gazdazubb, експедиція до Руїни завершена! Здобич: нічого 😔 | 🎒 Інвентар повний!',
    BotsMessageType.EXPEDITION_LOOT,
  ],
  [
    '@gazdazubb, кулдаун на експедицію: 29хв 🗺️',
    BotsMessageType.EXPEDITION_COOLDOWN,
  ],
  ['@gazdazubb, ти не на експедиції 🗺️', BotsMessageType.EXPEDITION_NONE],
  [
    '@gazdazubb, невідома локація! !експедиція щоб побачити список 🗺️',
    BotsMessageType.EXPEDITION_UNKNOWN,
  ],
  [
    '@neohomka, потрібен 10 рівень для експедицій! 🗺️',
    BotsMessageType.EXPEDITION_LEVEL_REQUIRED,
  ],
  ['@linenmornings, ти зараз зайнятий! 🗺️', BotsMessageType.EXPEDITION_BUSY],
  [
    '📊 @gazdazubb, рівень 13 потребує: 🏺Артефакт руїн: 2/2✅ | 🪙Стародавня монета: 6/8❌',
    BotsMessageType.LEVEL_GOODS,
  ],
  ['🗺️ @gazdazubb знайшов скарб: +121🪶!', BotsMessageType.INTELLIGENCE_RESULT],
  [
    '⬆️ @dusk_rue досяг рівня 2 — Рибалка! 🎉',
    BotsMessageType.PLAYER_LEVELED_UP,
  ],
  [
    '🎉 @gazdazubb підвищив рівень до 12! «Дослідник» | Витрачено: 💠Печерний діамантx2, 🪨Сталактитx5',
    BotsMessageType.PLAYER_LEVELED_UP,
  ],
] as const)('detects %s', async (raw, expected) => {
  expect(await detect(raw)).toBe(expected);
});

test('does not take a missing bottle quest for a missing daily one', async () => {
  expect(
    await detect(
      '@gazdazubb, у тебе немає активного квесту. Лови рибу — шанс знайти пляшку! 🍾',
    ),
  ).not.toBe(BotsMessageType.DAILY_QUEST_NOT_ACTIVE);
});

test('does not take the wish reminder for a wish', async () => {
  expect(
    await detect(
      '🌙 Раз на день загадай бажання місяцю — !бажання. Може випасти хутро, короткий баф чи навіть джекпот!',
    ),
  ).not.toBe(BotsMessageType.WISH_MADE);
});
