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
