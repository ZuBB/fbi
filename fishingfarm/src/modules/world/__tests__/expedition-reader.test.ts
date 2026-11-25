import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { PlayersRepository } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { ExpeditionId } from '../../../shared/protocol/expeditions.js';
import { GoodsCategory } from '../../../shared/protocol/goods-catalog.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createRawMessageProcessor } from '../../processor/testing/raw-message-processor.js';
import { MessageScheduler } from '../../scheduler/index.js';
import { readPlayerWorld } from '../read-player-world.js';
import { ExpeditionStatus, type PlayerWorld } from '../world.types.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const T0 = Date.parse('2026-07-20T04:40:34.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const MINUTE = 60;
const HOUR = 60 * MINUTE;

// Texts are copied from recorded production chat.
const LIST =
  '🗺️ @gazdazubb, доступні експедиції: 🌴Джунглі (рів.10, 2г) | 🦇Печери (рів.11, 2г30хв) | 🏛️Руїни (рів.12, 3г) — !експедиція <назва>';
const RUINS_STARTED =
  '🗺️ @gazdazubb вирушив в експедицію: 🏛️Руїни! Тривалість: 3г | !експедиція статус';
const CAVES_STARTED =
  '🗺️ @gazdazubb вирушив в експедицію: 🦇Печери! Тривалість: 2г 30хв | !експедиція статус';
const IN_PROGRESS = '🗺️ @gazdazubb, експедиція до Руїни... Залишилось: 0г 8хв';
const READY =
  '🗺️ @gazdazubb, експедиція до Руїни завершена! Напиши !експедиція забрати щоб отримати лут 🎒';
const LOOT =
  '🗺️ @gazdazubb, експедиція до Руїни завершена! Здобич: 🪙Стародавня монетаx1';
const CAVES_LOOT =
  '🗺️ @gazdazubb, експедиція до Печери завершена! Здобич: 💠Печерний діамантx1 🪨Сталактитx2';
const LEVELLED_UP =
  '🎉 @gazdazubb підвищив рівень до 12! «Дослідник» | Витрачено: 💠Печерний діамантx2, 🪨Сталактитx5';
const VOIDED =
  '🗺️ @gazdazubb, експедиція до Руїни завершена! Здобич: нічого 😔 | 🎒 Інвентар повний!';
const COOLDOWN = '@gazdazubb, кулдаун на експедицію: 21хв 🗺️';
const NONE = '@gazdazubb, ти не на експедиції 🗺️';
const SEA_FIND = '🗺️ @gazdazubb знайшов скарб: +121🪶!';
const LEVEL_GOODS =
  '📊 @gazdazubb, рівень 13 потребує: 🏺Артефакт руїн: 2/2✅ | 🪙Стародавня монета: 6/8❌';
const INVENTORY =
  '🎒 @gazdazubb (105/270): 🥕Морква x7 | 💎Кристал Джунглів x2 | 🍄Світний гриб x1';

describe('readPlayerWorld expeditions', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  const worldAt = (seconds: number): PlayerWorld =>
    readPlayerWorld(db, PLAYER.id, at(seconds));

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    processRaw = createRawMessageProcessor({
      db,
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('knows nothing without expedition replies', async () => {
    await processRaw({ text: SEA_FIND, at: at(0) });

    expect(worldAt(1).expedition).toBeNull();
    expect(worldAt(1).levelGoods).toBeNull();
  });

  test('the list means none is out', async () => {
    await processRaw({ text: LIST, at: at(0) });

    expect(worldAt(1).expedition?.value).toEqual({
      status: ExpeditionStatus.Idle,
      expedition: null,
      endsAt: null,
      cooldownUntil: null,
      collectedAt: null,
      voided: false,
      loot: {},
    });
  });

  test('a launch is back after its duration and a minute', async () => {
    const id = await processRaw({ text: RUINS_STARTED, at: at(0) });

    expect(worldAt(1).expedition).toEqual({
      value: {
        status: ExpeditionStatus.Out,
        expedition: ExpeditionId.Ruins,
        endsAt: at(3 * HOUR + MINUTE),
        cooldownUntil: null,
        collectedAt: null,
        voided: false,
        loot: {},
      },
      observedAt: at(0),
      messageId: id,
    });
  });

  test('reads hours and minutes of a launch', async () => {
    await processRaw({ text: CAVES_STARTED, at: at(0) });

    expect(worldAt(1).expedition?.value).toMatchObject({
      expedition: ExpeditionId.Caves,
      endsAt: at(2 * HOUR + 30 * MINUTE + MINUTE),
    });
  });

  test('a status reply moves the end to its time left', async () => {
    await processRaw({ text: RUINS_STARTED, at: at(0) });
    await processRaw({ text: IN_PROGRESS, at: at(3 * HOUR - 10 * MINUTE) });

    expect(worldAt(3 * HOUR).expedition?.value).toMatchObject({
      status: ExpeditionStatus.Out,
      expedition: ExpeditionId.Ruins,
      endsAt: at(3 * HOUR - 10 * MINUTE + 9 * MINUTE),
    });
  });

  test('a finished expedition waits to be collected', async () => {
    await processRaw({ text: READY, at: at(0) });

    expect(worldAt(1).expedition?.value).toMatchObject({
      status: ExpeditionStatus.Ready,
      expedition: ExpeditionId.Ruins,
      endsAt: null,
    });
  });

  test('collecting starts the 30-minute cooldown', async () => {
    await processRaw({ text: READY, at: at(0) });
    await processRaw({ text: LOOT, at: at(10) });

    expect(worldAt(11).expedition?.value).toEqual({
      status: ExpeditionStatus.Idle,
      expedition: null,
      endsAt: null,
      cooldownUntil: at(10 + 31 * MINUTE),
      collectedAt: at(10),
      voided: false,
      loot: { ancient_coin: 1 },
    });
  });

  test('remembers what the latest harvest brought, by catalog id', async () => {
    await processRaw({ text: LOOT, at: at(0) });
    await processRaw({ text: CAVES_LOOT, at: at(HOUR) });

    expect(worldAt(HOUR + 1).expedition?.value.loot).toEqual({
      cave_diamond: 1,
      stalactite: 2,
    });
  });

  test('a level-up after the harvest leaves its goods to the player', async () => {
    await processRaw({ text: CAVES_LOOT, at: at(0) });
    await processRaw({ text: LEVELLED_UP, at: at(MINUTE) });

    expect(worldAt(MINUTE + 1).expedition?.value).toMatchObject({
      collectedAt: at(0),
      loot: {},
    });
  });

  test('loot lost to a full inventory starts the cooldown too', async () => {
    await processRaw({ text: VOIDED, at: at(0) });

    expect(worldAt(1).expedition?.value).toMatchObject({
      status: ExpeditionStatus.Idle,
      cooldownUntil: at(31 * MINUTE),
      collectedAt: at(0),
      voided: true,
      loot: {},
    });
  });

  test('a cooldown reply sets when the next launch is allowed', async () => {
    await processRaw({ text: LOOT, at: at(0) });
    await processRaw({ text: COOLDOWN, at: at(9 * MINUTE) });

    expect(worldAt(9 * MINUTE).expedition?.value.cooldownUntil).toEqual(
      at(9 * MINUTE + 22 * MINUTE),
    );
  });

  test('"not on an expedition" means none is out', async () => {
    await processRaw({ text: RUINS_STARTED, at: at(0) });
    await processRaw({ text: NONE, at: at(10) });

    expect(worldAt(11).expedition?.value.status).toBe(ExpeditionStatus.Idle);
  });

  test('sea finds keep their own meaning', async () => {
    await processRaw({ text: RUINS_STARTED, at: at(0) });
    await processRaw({ text: SEA_FIND, at: at(10) });

    expect(worldAt(11).expedition?.value.status).toBe(ExpeditionStatus.Out);
  });

  test('reads what the next level needs', async () => {
    await processRaw({ text: LEVEL_GOODS, at: at(0) });

    expect(worldAt(1).levelGoods?.value).toEqual({
      level: 13,
      need: { ruins_artifact: 2, ancient_coin: 8 },
      have: { ruins_artifact: 2, ancient_coin: 6 },
      xp: null,
      unread: [],
    });
  });

  test('keeps the goods it could not read', async () => {
    await processRaw({
      text: '📊 @gazdazubb, рівень 14 потребує: 🔮Невідомий камінь: 0/2❌ | 🏺Артефакт руїн: 1/2❌',
      at: at(0),
    });

    expect(worldAt(1).levelGoods?.value).toEqual({
      level: 14,
      need: { ruins_artifact: 2 },
      have: { ruins_artifact: 1 },
      xp: null,
      unread: ['🔮Невідомий камінь: 0/2❌'],
    });
  });

  test('reads the XP still short', async () => {
    await processRaw({
      text: '📊 @gazdazubb, рівень 11 потребує: XP: 50,209/58,000 | 💎Кристал Джунглів: 0/3❌',
      at: at(0),
    });

    expect(worldAt(1).levelGoods?.value).toEqual({
      level: 11,
      need: { jungle_crystal: 3 },
      have: { jungle_crystal: 0 },
      xp: { have: 50_209, need: 58_000 },
      unread: [],
    });
  });

  test('reads the inventory space and the artifacts in it', async () => {
    await processRaw({ text: INVENTORY, at: at(0) });

    const world = worldAt(1);

    expect(world.inventorySpace?.value).toEqual({ used: 105, total: 270 });
    expect(world.inventory?.value).toContainEqual({
      id: 'jungle_crystal',
      name: 'Кристал Джунглів',
      quantity: 2,
      category: GoodsCategory.Artifact,
      epLevel: null,
    });
    expect(
      world.inventory?.value.find((item) => item.name === 'Світний гриб')?.id,
    ).toBe('glowing_mushroom');
  });
});
