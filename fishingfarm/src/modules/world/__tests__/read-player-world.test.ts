import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { PlayersRepository } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createRawMessageProcessor } from '../../processor/testing/raw-message-processor.js';
import { MessageScheduler } from '../../scheduler/index.js';
import { readPlayerWorld } from '../read-player-world.js';
import {
  CurrentLocation,
  GoodsCategory,
  DailyTask,
  FactName,
  Occupation,
} from '../world.types.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const T0 = Date.parse('2026-10-19T10:00:00.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);

describe('readPlayerWorld', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    processRaw = createRawMessageProcessor({
      db,
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('has no location without evidence', () => {
    const world = readPlayerWorld(db, PLAYER.id, at(0));

    expect(world.location).toBeNull();
    expect(world.occupation).toBeNull();
    expect(world.boat).toBeNull();
  });

  test('keeps the newest location even when older evidence arrives later', async () => {
    const newer = await processRaw({
      text: '🛳️ @gazdazubb виплив! Галеон (110 риб) | !рибалка ловити, !повернутись здати 🎣',
      at: at(20),
    });
    await processRaw({
      text: '🚣 @gazdazubb здав 37 риб → +12788💰',
      at: at(10),
    });

    const world = readPlayerWorld(db, PLAYER.id, at(30));

    expect(world.location).toEqual({
      value: CurrentLocation.Sea,
      observedAt: at(20),
      messageId: newer,
    });
    expect(world.boat).toEqual({ load: 0, capacity: 110, isFull: false });
  });

  test('ignores replies addressed to other players', async () => {
    await processRaw({
      text: '⛏️ @ortusss пішов у шахту на 60 хв 🪨',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).location).toBeNull();
  });

  test('reports an activity until return evidence, even after its expected end', async () => {
    await processRaw({
      text: '⛏️ @gazdazubb пішов у шахту на 5 хв 🪨',
      at: at(0),
    });

    const during = readPlayerWorld(db, PLAYER.id, at(60));
    expect(during.location?.value).toBe(CurrentLocation.Mine);
    expect(during.occupation).toEqual({
      kind: Occupation.Mining,
      endsAt: at(300),
      overdue: false,
    });

    const late = readPlayerWorld(db, PLAYER.id, at(600));
    expect(late.occupation).toMatchObject({
      kind: Occupation.Mining,
      overdue: true,
    });

    await processRaw({
      text: '⛏️ @gazdazubb повернувся з шахти! +1850💰 | 🪨камінь x9 🪏',
      at: at(610),
    });

    const back = readPlayerWorld(db, PLAYER.id, at(611));
    expect(back.location?.value).toBe(CurrentLocation.Shore);
    expect(back.occupation).toBeNull();
  });

  test('reads what the latest trip brought back, named by the catalog', async () => {
    const returned = await processRaw({
      text: "⛏️ @gazdazubb повернувся з шахти! +347💰 | 🪨камінь x4 | 🪱Черв'як x2 | 🐚Тропічна сіль x1 🪏",
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).haul).toEqual({
      value: [
        {
          id: 'stone',
          name: 'камінь',
          quantity: 4,
          category: GoodsCategory.Manor,
          epLevel: null,
        },
        {
          id: 'worm',
          name: "Черв'як",
          quantity: 2,
          category: GoodsCategory.Mine,
          epLevel: null,
        },
        {
          id: 'tropical_salt',
          name: 'Тропічна сіль',
          quantity: 1,
          category: GoodsCategory.ExtendedPrestige,
          epLevel: 1,
        },
      ],
      observedAt: at(0),
      messageId: returned,
    });
  });

  test('reads the levels and XP from the profile', async () => {
    await processRaw({
      text: '@gazdazubb: ★23 ✦1 Lv.10 Бог рибалки (60677/58000xp) | 👑Герцог | 🎣 Вудка Посейдона',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).profile?.value).toEqual({
      level: 10,
      prestigeLevel: 23,
      extendedPrestigeLevel: 1,
      xp: 60677,
    });
  });

  describe('the profile between replies', () => {
    const PROFILE_REPLY =
      '@gazdazubb: ★23 ✦1 Lv.9 Легенда (49000/50000xp) | 👑Герцог | 🎣 Вудка Посейдона';

    test('adds every XP award since the reply, levels included', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      for (const [offset, text] of [
        [
          10,
          '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
        ],
        [
          20,
          '🎣 @gazdazubb витягнув... 👢 старий чобіт! +15 хутро 😅 (+2xp) ⏳00:04',
        ],
        [
          30,
          '🧓 Старий рибак підійшов до @gazdazubb: «Синку, тримай вудку під кутом 45°!» +18xp 📚',
        ],
        [40, '🧓 Дід-рибалка показав @gazdazubb секретний вузол! +24xp 🪢'],
        [
          50,
          '🧓 Місцевий рибак розповів @gazdazubb де клює найкраще! +32xp 🗺️',
        ],
        [60, '📜✅ @gazdazubb виконав квест: Спіймай 3 Щуки! +350💰 +120xp 🎉'],
        [
          70,
          '📋✅ @gazdazubb виконав дейлі квест: Завершити сесію на галявині! +240💰 +36xp 🎉',
        ],
        [80, '🏆 @gazdazubb, 1,000 риб! ТИСЯЧНИК! +10000💰 +2000xp'],
        [
          90,
          '📜✅ @gazdazubb, історія завершена [⭐⭐Середня]! +10,400🪶 +2600XP (x1.3)',
        ],
      ] as const) {
        await processRaw({ text, at: at(offset) });
      }

      expect(readPlayerWorld(db, PLAYER.id, at(91)).profile).toEqual({
        value: {
          // 53866 XP is past Lv.10's 50000, which no message announced.
          level: 10,
          prestigeLevel: 23,
          extendedPrestigeLevel: 1,
          xp: 49000 + 34 + 2 + 18 + 24 + 32 + 120 + 36 + 2000 + 2600,
        },
        observedAt: at(90),
        messageId: expect.any(String),
      });
    });

    test('skips offers, awards before the reply, and other players', async () => {
      await processRaw({
        text: '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
        at: at(0),
      });
      await processRaw({ text: PROFILE_REPLY, at: at(10) });
      await processRaw({
        text: '🍾 @gazdazubb знайшов пляшку з посланням! Квест: Спіймай 3 Щуки. Нагорода: 350💰 +120xp',
        at: at(20),
      });
      await processRaw({
        text: '🎣 @ortusss зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
        at: at(30),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(31)).profile?.value.xp).toBe(
        49000,
      );
    });

    test('keeps the XP total across a level-up', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '🎣✨ @gazdazubb ЗЛОВИВ 🦑 Кракен!!! +18483 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+1670xp) 🚣14/110 ⏳23:47',
        at: at(10),
      });
      await processRaw({
        text: '⬆️ @gazdazubb досяг рівня 10 — Бог рибалки! 🎉',
        at: at(11),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(12)).profile?.value).toEqual({
        level: 10,
        prestigeLevel: 23,
        extendedPrestigeLevel: 1,
        xp: 50670,
      });
    });

    test('takes a level bought with `!рівень`', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '🎉 @gazdazubb підвищив рівень до 11! «Мандрівник» | Витрачено: 💎Кристал Джунглівx3',
        at: at(10),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(11)).profile?.value).toEqual({
        level: 11,
        prestigeLevel: 23,
        extendedPrestigeLevel: 1,
        xp: 49000,
      });
    });

    test('starts again from the first level after a prestige', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '🌟 @gazdazubb ПРЕСТИЖ 24! ★24 💸 Податок: -271,570🪶, залишилось 105,000🪶. Постійні бонуси: +96% хутро, +96% XP, +20% рідкісність, -88% кулдаун 🎉',
        at: at(10),
      });
      await processRaw({
        text: '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+24xp) 🚣5/110 🪱 ⏳17:38',
        at: at(20),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(21)).profile?.value).toEqual({
        level: 1,
        prestigeLevel: 24,
        extendedPrestigeLevel: 1,
        xp: 24,
      });
    });

    // Recorded on 2026-07-29: the reset, the daily bonus's unseen 32 XP, then
    // a story that jumps six levels without a level-up message.
    test('starts again after an extended prestige and levels up by XP', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '🌟⭐ @gazdazubb ПОКРАЩЕНИЙ ПРЕСТИЖ 2! ⭐ | -1★ звичайного престижу | Бонуси: +6% хутро, +6% XP, +2% рідкісність | Відкрито: 🕳️ Безодня, нові зілля 🎉',
        at: at(10),
      });

      const reset = readPlayerWorld(db, PLAYER.id, at(11));
      expect(reset.profile?.value).toEqual({
        level: 1,
        prestigeLevel: 22,
        extendedPrestigeLevel: 2,
        xp: 0,
      });
      expect(reset.stale.profile).toBe(true);

      await processRaw({
        text: '@gazdazubb: ★22 ✦2 Lv.1 Новачок (32/100xp) | 👑Герцог | 🎣 Базова вудка',
        at: at(20),
      });
      await processRaw({
        text: '📜✅ @gazdazubb, історія завершена [⭐⭐⭐⭐Екстрім]! +37,500🪶 +7500XP (x2.5) | Бонус: 2x XP на 24г + значок 🌈',
        at: at(30),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(31)).profile?.value).toEqual({
        level: 7,
        prestigeLevel: 22,
        extendedPrestigeLevel: 2,
        xp: 7532,
      });
    });

    test('keeps a bought level past Lv.10 whatever the XP', async () => {
      await processRaw({
        text: '@gazdazubb: Lv.12 Бог рибалки (112397/80000xp) | 🎣 Вудка Посейдона',
        at: at(0),
      });
      await processRaw({
        text: '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
        at: at(10),
      });

      expect(
        readPlayerWorld(db, PLAYER.id, at(11)).profile?.value,
      ).toMatchObject({ level: 12, xp: 112431 });
    });

    test('ignores the rod details, which have no prestige marks', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '@gazdazubb: Lv.9 Легенда (49100/50000xp) | Вудка Посейдона | +30% улов | +13% рідкість | 🐉 !вудка крафт — Вудка Левіафана (EP)',
        at: at(10),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(11)).profile?.value).toEqual({
        level: 9,
        prestigeLevel: 23,
        extendedPrestigeLevel: 1,
        xp: 49000,
      });
    });

    test('is stale after a daily bonus, a missed police check, a wish or a new species', async () => {
      for (const [offset, text] of [
        [
          10,
          '🎁 @gazdazubb отримав щоденний бонус: +121 хутро! Серія: 🔥🔥🔥 3/30 (x1.2)',
        ],
        [20, "🚨 @gazdazubb не пред'явив документи! Попередження! 🚫🎣"],
        [30, "🚨 @gazdazubb не пройшов перевірку! Інспектор запам'ятав 🚫🎣"],
        [40, '🚨 @gazdazubb проігнорував інспектора! Записано в протокол 📋🎣'],
        [50, '🌙 @gazdazubb загадав бажання місяцю… +107💰!'],
        [
          60,
          '🐠 @gazdazubb НОВИЙ ВИД для акваріуму: ✨ Золота рибка! (28/45) 🏛️',
        ],
      ] as const) {
        await processRaw({ text: PROFILE_REPLY, at: at(offset - 5) });
        await processRaw({ text, at: at(offset) });

        expect(
          readPlayerWorld(db, PLAYER.id, at(offset + 1)).stale.profile,
        ).toBe(true);
      }
    });

    test('is stale after a daily cup result that names the player', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '🏆 🐟 Рибалка: 🥇 @thirdfile — 157 (+50000💰) | 🥈 @linenmornings — 142 (+25000💰)',
        at: at(10),
      });
      expect(readPlayerWorld(db, PLAYER.id, at(11)).stale.profile).toBe(false);

      await processRaw({
        text: '🏆 ⛏️ Робота: 🥇 @plainvale — 343 (+50000💰) | 🥈 @linenmornings — 339 (+25000💰) | 🥉 @gazdazubb — 274 (+10000💰)',
        at: at(20),
      });
      expect(readPlayerWorld(db, PLAYER.id, at(21)).stale.profile).toBe(true);
    });

    test('is stale after a guild raid win only for its fighters', async () => {
      const won =
        '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! Гільдія +500 XP.';

      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({ text: won, at: at(60) });
      expect(readPlayerWorld(db, PLAYER.id, at(61)).stale.profile).toBe(false);

      await processRaw({
        text: '@gazdazubb завдає 100 шкоди! 🗿 HP: 11577/15000',
        at: at(1_000),
      });
      await processRaw({ text: won, at: at(1_100) });
      expect(readPlayerWorld(db, PLAYER.id, at(1_101)).stale.profile).toBe(
        true,
      );

      await processRaw({ text: PROFILE_REPLY, at: at(1_200) });
      expect(readPlayerWorld(db, PLAYER.id, at(1_201)).stale.profile).toBe(
        false,
      );
    });

    test('is stale after a weekly cup result that names the player', async () => {
      new PlayersRepository(db).ensure({
        login: 'ortusss',
        twitchUserId: '9000000002',
      });
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({
        text: '@ortusss: Lv.9 Легенда (100/50000xp) | 🎣 Вудка Посейдона',
        at: at(0),
      });
      await processRaw({
        text: '🏆🏆 Кубок тижня ⛏️ Робота: 🥇 @linenmornings — 2778 (+100000💰) | 🥈 @gazdazubb — 2059 (+50000💰)',
        at: at(10),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(11)).stale.profile).toBe(true);
      expect(readPlayerWorld(db, '@ortusss', at(11)).stale.profile).toBe(false);

      await processRaw({ text: PROFILE_REPLY, at: at(20) });
      expect(readPlayerWorld(db, PLAYER.id, at(21)).stale.profile).toBe(false);
    });

    test('is stale after a sea boss win only for its fighters', async () => {
      const won =
        '🐉 Морський Змій ПЕРЕМОЖЕНИЙ! 🎉 Учасники (5) отримали по 5000💰! Топ: @gazdazubb: 5252шк | @linenmornings: 2072шк | @thirdfile: 1934шк';

      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      await processRaw({ text: won, at: at(60) });
      expect(readPlayerWorld(db, PLAYER.id, at(61)).stale.profile).toBe(false);

      await processRaw({
        text: '⚔️ @gazdazubb атакує 🐉 на 101 шкоди! HP: 14203/17500 (81%)',
        at: at(1_000),
      });
      await processRaw({ text: won, at: at(1_100) });
      expect(readPlayerWorld(db, PLAYER.id, at(1_101)).stale.profile).toBe(
        true,
      );

      await processRaw({ text: PROFILE_REPLY, at: at(1_200) });
      expect(readPlayerWorld(db, PLAYER.id, at(1_201)).stale.profile).toBe(
        false,
      );
    });

    test('is stale after a quest or an achievement until the next reply', async () => {
      await processRaw({ text: PROFILE_REPLY, at: at(0) });
      expect(readPlayerWorld(db, PLAYER.id, at(1)).stale.profile).toBe(false);

      await processRaw({
        text: '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
        at: at(5),
      });
      expect(readPlayerWorld(db, PLAYER.id, at(6)).stale.profile).toBe(false);

      for (const [offset, text] of [
        [10, '📜✅ @gazdazubb виконав квест: Спіймай 3 Щуки! +350💰 +120xp 🎉'],
        [
          20,
          '📋✅ @gazdazubb виконав дейлі квест: Завершити сесію на галявині! +240💰 +36xp 🎉',
        ],
        [
          30,
          '🌟 @gazdazubb виконав свою частку тижневого квесту! !тиждень щоб забрати',
        ],
        [40, '🌍🎁 @gazdazubb забрав нагороду тижневого квесту: +11286💰!'],
        [50, '🏆 @gazdazubb отримав досягнення ⛵Капітан! +600💰 🎉'],
        [60, '🏆 @gazdazubb, 100 риб! Сотня! +2000💰 +500xp'],
      ] as const) {
        await processRaw({ text: PROFILE_REPLY, at: at(offset - 5) });
        await processRaw({ text, at: at(offset) });

        expect(
          readPlayerWorld(db, PLAYER.id, at(offset + 1)).stale.profile,
        ).toBe(true);
      }

      await processRaw({ text: PROFILE_REPLY, at: at(70) });
      expect(readPlayerWorld(db, PLAYER.id, at(71)).stale.profile).toBe(false);
    });
  });

  test('uses remaining time from an already-busy reply', async () => {
    await processRaw({
      text: '@gazdazubb, ти вже на галявині! ~47 хв залишилось 🌿',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).occupation).toEqual({
      kind: Occupation.Gathering,
      endsAt: at(47 * 60),
      overdue: false,
    });
  });

  test('derives a full boat from the catch load', async () => {
    await processRaw({
      text: '🎣 @gazdazubb зловив 🐟 Сазан! +386 хутро (+34xp) 📈x1.5 🚣110/110 ⏳23:41',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).boat).toEqual({
      load: 110,
      capacity: 110,
      isFull: true,
    });
  });

  test('takes exact cooldowns from not-ready replies', async () => {
    await processRaw({
      text: '@gazdazubb, вудка ще сохне! Зачекай 1хв 16с 🎣',
      at: at(0),
    });
    await processRaw({
      text: '@gazdazubb, зачекай 4хв 44с перед наступною розвідкою!',
      at: at(5),
    });
    await processRaw({
      text: '@gazdazubb, серп відпочиває! Зачекай 0хв 44с ⏳🌿',
      at: at(10),
    });

    const { cooldowns } = readPlayerWorld(db, PLAYER.id, at(11));

    expect(cooldowns.fishing).toEqual(at(76));
    expect(cooldowns.scout).toEqual(at(5 + 284));
    expect(cooldowns.gather).toEqual(at(54));
    expect(cooldowns.dig).toEqual(new Date(0));
  });

  test('rests a tool five minutes from the return, however long the trip', async () => {
    await processRaw({
      text: '🌿 @gazdazubb пішов на галявину на 30 хв 🌲',
      at: at(0),
    });
    await processRaw({
      text: '🌿 @gazdazubb повернувся з галявини! +885💰 | 🪵дерево x17 🌲',
      at: at(1_800),
    });

    const rested = readPlayerWorld(db, PLAYER.id, at(1_801)).cooldowns;
    expect(rested.gather).toEqual(at(2_100));
    expect(rested.dig).toEqual(new Date(0));

    // A later "wait N" answer is exact and wins over the estimate.
    await processRaw({
      text: '@gazdazubb, серп відпочиває! Зачекай 4хв 0с ⏳🌿',
      at: at(1_860),
    });
    expect(readPlayerWorld(db, PLAYER.id, at(1_861)).cooldowns.gather).toEqual(
      at(2_100),
    );
  });

  test('estimates the rod cooldown from the last catch', async () => {
    await processRaw({
      text: '🎣 @gazdazubb зловив 🐟 Сазан! +386 хутро (+34xp) 📈x1.5 🚣12/110 ⏳23:41',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).cooldowns.fishing).toEqual(
      at(300),
    );
  });

  // linenmornings on 2026-11-06: the game kept the running cooldown after a
  // move to a -15% spot and shortened only the next one.
  test('applies a spot reached mid-cooldown from the next catch', async () => {
    const caught =
      '🎣 @gazdazubb зловив 🐟 Налим! +182 хутро (+17xp) 🚣40/110 ⏳20:14';
    await processRaw({ text: caught, at: at(0) });
    await processRaw({
      text: '⚓ @gazdazubb переміщується на ❄️ Крижане джерело (-15% кулдаун)! Бонус активний!',
      at: at(101),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(102)).cooldowns.fishing).toEqual(
      at(300),
    );

    await processRaw({ text: caught, at: at(300) });

    expect(readPlayerWorld(db, PLAYER.id, at(301)).cooldowns.fishing).toEqual(
      at(300 + 255),
    );
  });

  test('reads the latest scouted spot as a candidate', async () => {
    const id = await processRaw({
      text: '🗺️ @gazdazubb знайшов ❄️ Крижане джерело (-15% кулдаун)! Напиши !пересунутись щоб перейти (3 хв)',
      at: at(0),
    });

    const world = readPlayerWorld(db, PLAYER.id, at(1));

    expect(world.scoutCandidate).toMatchObject({
      id,
      name: 'Крижане джерело',
      observedAt: at(0),
      expiresAt: at(180),
    });
    expect(world.cooldowns.scout).toEqual(at(300));
  });

  test('counts broadcast weather as observed for every player', async () => {
    await processRaw({
      text: '🌤️ Погода: 🌧️ Дощ | +10% улов | +5% рідкісність',
      at: at(0),
      recordedAt: at(2),
    });

    const world = readPlayerWorld(db, PLAYER.id, at(3));

    expect(world.observedSince(FactName.Weather, at(1))).toBe(true);
    expect(world.observedSince(FactName.Weather, at(3))).toBe(false);
    expect(world.observedSince(FactName.Profile, at(0))).toBe(false);
    expect(world.shared.weather?.observedAt).toEqual(at(0));
  });

  test('reads when each daily was last done and the latest quest offers', async () => {
    await processRaw({
      text: '🎁 @gazdazubb отримав щоденний бонус: +124 хутро! Серія: 🔥🔥 2/30 (x1.1)',
      at: at(0),
    });
    await processRaw({
      text: '🎁 @ortusss отримав щоденний бонус: +209 хутро! Серія: 🔥 1/30 (x1.0)',
      at: at(1),
    });
    await processRaw({
      text: '🌙 @gazdazubb, ти вже загадував бажання сьогодні. Повертайся завтра! ✨',
      at: at(5),
    });
    const offered = await processRaw({
      text: '📋 Дейлі квести: 1. Спіймай 5 риб (300💰) | 2. Завершити сесію на галявині (240💰) | 3. Наповни човен повністю (900💰) — !дейлі <номер>',
      at: at(10),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(20)).dailies).toEqual({
      doneAt: {
        [DailyTask.Bonus]: at(0),
        [DailyTask.Wish]: at(5),
        [DailyTask.Quest]: null,
      },
      questOffers: [
        {
          value: [
            { number: 1, title: 'Спіймай 5 риб', reward: 300 },
            { number: 2, title: 'Завершити сесію на галявині', reward: 240 },
            { number: 3, title: 'Наповни човен повністю', reward: 900 },
          ],
          observedAt: at(10),
          messageId: offered,
        },
      ],
    });

    await processRaw({
      text: '@gazdazubb, ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅',
      at: at(30),
    });

    expect(
      readPlayerWorld(db, PLAYER.id, at(31)).dailies.doneAt[DailyTask.Quest],
    ).toEqual(at(30));
  });

  test('reads quest offers addressed to the player, but not to others', async () => {
    const shared = await processRaw({
      text: '📋 Дейлі квести: 1. Спіймай 5 риб (300💰) — !дейлі <номер>',
      at: at(0),
    });
    const own = await processRaw({
      text: '📋 @gazdazubb Дейлі квести: 1. Зібрати 10 трав (510💰) | 2. Спіймай 3 риби (180💰) — !дейлі <номер>',
      at: at(10),
    });
    await processRaw({
      text: '📋 @ortusss Дейлі квести: 1. Знайти 2 кремені (360💰) — !дейлі <номер>',
      at: at(20),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(30)).dailies.questOffers).toEqual([
      {
        value: [
          { number: 1, title: 'Зібрати 10 трав', reward: 510 },
          { number: 2, title: 'Спіймай 3 риби', reward: 180 },
        ],
        observedAt: at(10),
        messageId: own,
      },
      {
        value: [{ number: 1, title: 'Спіймай 5 риб', reward: 300 }],
        observedAt: at(0),
        messageId: shared,
      },
    ]);
  });

  test('marks buffs stale after a wish', async () => {
    await processRaw({
      text: '🌙 @gazdazubb загадав бажання місяцю… ✨ +12% улов на 30 хв!',
      at: at(0),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(1)).stale.buffs).toBe(true);
  });

  // A summary from the shore lists no boat, so the boat needs a fresh one.
  test.each([
    '🚣 @gazdazubb виплив! Баркас (35 риб) | !рибалка ловити, !повернутись здати 🎣',
    '⬆️🚢 @gazdazubb покращив човен до рівня 4 — 🚢 Бригантина! Ємність: 80 🎉',
  ])('marks buffs stale after %s', async (text) => {
    await processRaw({
      text: '✨ @gazdazubb бафи: 🎣+10%улов +5%рідк',
      at: at(0),
    });
    await processRaw({ text, at: at(10) });

    expect(readPlayerWorld(db, PLAYER.id, at(11)).stale.buffs).toBe(true);
  });

  test('marks buffs stale after a relocation until they are refreshed', async () => {
    await processRaw({
      text: '✨ @gazdazubb бафи: 🎣+10%улов +5%рідк',
      at: at(0),
    });
    await processRaw({
      text: '⚓ @gazdazubb переміщується на 💧 Мілководдя (+3% рідкісність)! Бонус активний!',
      at: at(10),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(11)).stale.buffs).toBe(true);

    await processRaw({
      text: '✨ @gazdazubb бафи: 🎣+10%улов +8%рідк',
      at: at(20),
    });

    expect(readPlayerWorld(db, PLAYER.id, at(21)).stale.buffs).toBe(false);
  });

  test('knows the first registered player is the main one', () => {
    expect(readPlayerWorld(db, PLAYER.id, at(0)).main).toBe(true);
  });

  describe('guild raid', () => {
    const SUMMONED =
      '⚔️ Гільдія ⚔️ РибоАгроРейх починає рейд на 🗿 Морський Голем (тір 1)! Бій через 2 хвилин. Учасники: gazdazubb, papagelu, kaktusoidka';
    const STARTED =
      '⚔️ РЕЙД ПОЧАВСЯ! 🗿 Морський Голем (тір 1) | HP: 15000 | Гільдія: ⚔️ РибоАгроРейх | Атакуйте: !атака';
    const WON =
      '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! Гільдія +500 XP.';

    test('reads a summoned raid as ahead, starting when the summons says', async () => {
      const id = await processRaw({ text: SUMMONED, at: at(0) });

      expect(readPlayerWorld(db, PLAYER.id, at(10)).shared.guildRaid).toEqual({
        value: {
          boss: '🗿 Морський Голем (тір 1)',
          hp: null,
          startsAt: at(120),
          started: false,
          won: false,
          endedAt: null,
        },
        observedAt: at(0),
        messageId: id,
      });
    });

    test('follows the raid through its start to the win', async () => {
      await processRaw({ text: SUMMONED, at: at(0) });
      await processRaw({ text: STARTED, at: at(120) });

      const fight = readPlayerWorld(db, PLAYER.id, at(130)).shared.guildRaid;

      expect(fight?.value).toMatchObject({
        hp: 15000,
        startsAt: at(120),
        started: true,
        endedAt: null,
      });

      await processRaw({ text: WON, at: at(870) });

      expect(
        readPlayerWorld(db, PLAYER.id, at(871)).shared.guildRaid?.value,
      ).toMatchObject({ won: true, endedAt: at(870) });
    });

    test('assumes the boss leaves 15 minutes after the fight starts', async () => {
      await processRaw({ text: SUMMONED, at: at(0) });

      expect(
        readPlayerWorld(db, PLAYER.id, at(120 + 15 * 60)).shared.guildRaid
          ?.value,
      ).toMatchObject({ won: false, endedAt: at(120 + 15 * 60) });
    });

    test("an earlier raid's win does not end a new summons", async () => {
      await processRaw({ text: SUMMONED, at: at(0) });
      await processRaw({ text: STARTED, at: at(120) });
      await processRaw({ text: WON, at: at(600) });
      await processRaw({ text: SUMMONED, at: at(3_600) });

      expect(
        readPlayerWorld(db, PLAYER.id, at(3_610)).shared.guildRaid?.value,
      ).toMatchObject({ started: false, won: false, endedAt: null });
    });

    test('rests the attack 20 s after a hit, or as long as the game says', async () => {
      await processRaw({
        text: '@gazdazubb завдає 84 шкоди! 🗿 HP: 14916/15000',
        at: at(0),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(1)).cooldowns.attack).toEqual(
        at(20),
      );

      await processRaw({
        text: '@gazdazubb, кулдаун! Зачекай 6с.',
        at: at(10),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(11)).cooldowns.attack).toEqual(
        at(16),
      );
    });
  });

  describe('sea boss', () => {
    const APPEARED =
      '🐙 Гігантський Восьминіг АТАКУЄ! HP: 3000 | У вас 15 хвилин! Пишіть !атака ⚔️';

    test('reads the announced boss as up until something ends it', async () => {
      const id = await processRaw({ text: APPEARED, at: at(0) });

      expect(readPlayerWorld(db, PLAYER.id, at(60)).shared.seaBoss).toEqual({
        value: {
          name: 'Гігантський Восьминіг',
          hp: 3000,
          fleesAt: at(15 * 60),
          endedAt: null,
        },
        observedAt: at(0),
        messageId: id,
      });
    });

    test('takes the time the announcement states', async () => {
      await processRaw({
        text: '🦈 Акула-Мегалодон АТАКУЄ! HP: 7500 | У вас 5 хвилин! Пишіть !атака ⚔️',
        at: at(0),
      });

      expect(
        readPlayerWorld(db, PLAYER.id, at(5 * 60)).shared.seaBoss?.value,
      ).toMatchObject({ fleesAt: at(5 * 60), endedAt: at(5 * 60) });
    });

    test('ends the boss when it is beaten, even by players we do not know', async () => {
      await processRaw({ text: APPEARED, at: at(0) });
      await processRaw({
        text: '🐙 Гігантський Восьминіг ПЕРЕМОЖЕНИЙ! 🎉 Учасники (2) отримали по 800💰! Топ: @neohomka: 2477шк | @thirdfile: 523шк',
        at: at(200),
      });

      expect(
        readPlayerWorld(db, PLAYER.id, at(201)).shared.seaBoss?.value.endedAt,
      ).toEqual(at(200));
    });

    test('ends the boss when it flees or its time is up', async () => {
      await processRaw({ text: APPEARED, at: at(0) });

      expect(
        readPlayerWorld(db, PLAYER.id, at(15 * 60)).shared.seaBoss?.value
          .endedAt,
      ).toEqual(at(15 * 60));

      await processRaw({
        text: '🐙 Гігантський Восьминіг ВТІК! 66% шкоди 💀',
        at: at(15 * 60 + 2),
      });

      expect(
        readPlayerWorld(db, PLAYER.id, at(15 * 60 + 3)).shared.seaBoss?.value
          .endedAt,
      ).toEqual(at(15 * 60 + 2));
    });

    test('ends the boss when the game tells any player there is none', async () => {
      new PlayersRepository(db).ensure({
        login: 'thirdfile',
        twitchUserId: '1',
      });
      await processRaw({ text: APPEARED, at: at(0) });
      await processRaw({
        text: '@thirdfile, зараз немає боса!',
        at: at(200),
      });

      expect(
        readPlayerWorld(db, PLAYER.id, at(201)).shared.seaBoss?.value.endedAt,
      ).toEqual(at(200));
    });

    test('an older end does not end a newer boss', async () => {
      await processRaw({
        text: '🦈 Акула-Мегалодон ВТІК! 0% шкоди 💀',
        at: at(0),
      });
      await processRaw({
        text: '🦑 Кракен АТАКУЄ! HP: 25000 | У вас 5 хвилин! Пишіть !атака ⚔️',
        at: at(10),
      });

      const boss = readPlayerWorld(db, PLAYER.id, at(20)).shared.seaBoss;

      expect(boss?.value.name).toBe('Кракен');
      expect(boss?.value.hp).toBe(25000);
      expect(boss?.value.endedAt).toBeNull();
    });

    test('rests the attack 20 s after a hit, or as long as the game says', async () => {
      await processRaw({
        text: '⚔️ @gazdazubb атакує 🐙 на 311 шкоди! HP: 2689/3000 (90%)',
        at: at(0),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(1)).cooldowns.attack).toEqual(
        at(20),
      );

      await processRaw({
        text: '@gazdazubb, кулдаун атаки! 4с ⏳',
        at: at(10),
      });

      expect(readPlayerWorld(db, PLAYER.id, at(11)).cooldowns.attack).toEqual(
        at(14),
      );
    });
  });
});
