import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  PlayersRepository,
  ProfileReconciliationsRepository,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { createRawMessageProcessor } from '../../testing/raw-message-processor.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const T0 = Date.parse('2026-11-20T10:00:00.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const reply = (xp: number): string =>
  `@gazdazubb: ★23 ✦1 Lv.9 Легенда (${xp}/50000xp) | 👑Герцог | 🎣 Вудка Посейдона`;
// Texts are copied from recorded production chat.
const CATCH =
  '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38';
const DAILY_BONUS =
  '🎁 @gazdazubb отримав щоденний бонус: +121 хутро! Серія: 🔥🔥🔥 3/30 (x1.2)';
const BOSS_HIT = '⚔️ @gazdazubb атакує 🐉 на 101 шкоди! HP: 14203/17500 (81%)';
const BOSS_WON =
  '🐉 Морський Змій ПЕРЕМОЖЕНИЙ! 🎉 Учасники (5) отримали по 5000💰! Топ: @gazdazubb: 5252шк | @linenmornings: 2072шк | @thirdfile: 1934шк';

describe('profile reconciliations', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let reconciliations: ProfileReconciliationsRepository;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    reconciliations = new ProfileReconciliationsRepository(db);
    processRaw = createRawMessageProcessor({
      db,
      now: () => at(1_000),
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('keeps each reply beside the estimate and what came between', async () => {
    const first = await processRaw({ text: reply(49000), at: at(0) });
    await processRaw({ text: CATCH, at: at(10) });
    await processRaw({ text: DAILY_BONUS, at: at(20) });
    await processRaw({ text: BOSS_HIT, at: at(30) });
    await processRaw({ text: BOSS_WON, at: at(40) });
    const second = await processRaw({ text: reply(49514), at: at(50) });

    const [row, ...rest] = reconciliations.findByPlayer(PLAYER.id);

    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      message_id: second,
      player_id: PLAYER.id,
      replied_at: at(50).toISOString(),
      previous_message_id: first,
      previous_replied_at: at(0).toISOString(),
      estimated_level: 9,
      estimated_prestige_level: 23,
      estimated_extended_prestige_level: 1,
      estimated_xp: 49034,
      level: 9,
      prestige_level: 23,
      extended_prestige_level: 1,
      xp: 49514,
      xp_gap: 480,
      shown_xp: 34,
      xp_book_active: false,
    });
    expect(JSON.parse(row.events)).toEqual({
      'caught-fish-regular': 1,
      'daily-bonus': 1,
      'sea monster-took-hit': 1,
      'shared:sea monster-defeated': 1,
    });
    expect(JSON.parse(row.suspects)).toEqual([
      {
        type: 'daily-bonus',
        at: at(20).toISOString(),
        text: expect.stringContaining('щоденний бонус: +121 хутро!'),
      },
      {
        type: 'shared:sea monster-defeated',
        at: at(40).toISOString(),
        text: expect.stringContaining('Морський Змій ПЕРЕМОЖЕНИЙ!'),
      },
    ]);
  });

  test('lists wishes, new species and cup results among the suspects', async () => {
    await processRaw({ text: reply(49000), at: at(0) });
    await processRaw({
      text: '🌙 @gazdazubb загадав бажання місяцю… +107💰!',
      at: at(10),
    });
    await processRaw({
      text: '🐠 @gazdazubb НОВИЙ ВИД для акваріуму: ✨ Золота рибка! (28/45) 🏛️',
      at: at(20),
    });
    await processRaw({
      text: '🏆 🐟 Рибалка: 🥇 @gazdazubb — 1320 (+50000💰) | 🥈 @dusk_rue — 800 (+25000💰)',
      at: at(30),
    });
    await processRaw({ text: reply(49100), at: at(40) });

    const [row] = reconciliations.findByPlayer(PLAYER.id);

    expect(
      JSON.parse(row?.suspects ?? '[]').map(
        ({ type }: { type: string }) => type,
      ),
    ).toEqual(['wish-made', 'new-species-caught', 'shared:daily-cup-results']);
    expect(row?.xp_gap).toBe(100);
  });

  test('needs an earlier reply and keeps a retried reply once', async () => {
    await processRaw({ text: reply(49000), at: at(0), id: 'first' });
    expect(reconciliations.findByPlayer(PLAYER.id)).toEqual([]);

    await processRaw({ text: CATCH, at: at(10) });
    await processRaw({ text: reply(49034), at: at(20), id: 'second' });
    await processRaw({ text: reply(49034), at: at(20), id: 'second' });

    expect(
      reconciliations
        .findByPlayer(PLAYER.id)
        .map((row) => [row.message_id, row.xp_gap]),
    ).toEqual([['second', 0]]);
  });

  test('notes a 📖x2 XP buff from a story or a buff summary', async () => {
    await processRaw({
      text: '📜✅ @gazdazubb, історія завершена [⭐Легка]! +15,000🪶 +3000XP | Бонус: 2x XP на 24г + значок ⚡',
      at: at(0),
    });
    await processRaw({ text: reply(52000), at: at(10) });
    await processRaw({ text: CATCH, at: at(20) });
    await processRaw({ text: reply(52034), at: at(30) });
    // The story's buff runs out at 86 400 s.
    await processRaw({ text: reply(52034), at: at(86_500) });
    await processRaw({ text: CATCH, at: at(90_000) });
    await processRaw({ text: reply(52068), at: at(90_010) });
    await processRaw({
      text: '✨ @gazdazubb бафи: 🎣+4%улов +1%рідк | 🦆+6%XP | 📖x2 XP (23г58хв)',
      at: at(90_020),
    });
    await processRaw({ text: reply(52068), at: at(90_030) });

    expect(
      reconciliations
        .findByPlayer(PLAYER.id)
        .map((row) => [row.replied_at, row.xp_book_active]),
    ).toEqual([
      [at(30).toISOString(), true],
      [at(86_500).toISOString(), true],
      [at(90_010).toISOString(), false],
      [at(90_030).toISOString(), true],
    ]);
  });

  test('notes a 📖x2 XP buff from an achievement tier', async () => {
    await processRaw({ text: reply(52000), at: at(0) });
    await processRaw({
      text: '🏆 @gazdazubb отримав досягнення 🌿Мудрець! +12000💰 🎉 | 2x XP на 24г',
      at: at(10),
    });
    await processRaw({ text: reply(52000), at: at(20) });
    await processRaw({
      text: '🏆 @gazdazubb отримав досягнення 💎Цінитель! +3000💰 🎉',
      at: at(86_500),
    });
    await processRaw({ text: reply(52000), at: at(86_510) });
    await processRaw({ text: reply(52000), at: at(86_520) });

    expect(
      reconciliations
        .findByPlayer(PLAYER.id)
        .map((row) => [row.replied_at, row.xp_book_active]),
    ).toEqual([
      [at(20).toISOString(), true],
      // The buff ran until 86 410 s, after the previous reply.
      [at(86_510).toISOString(), true],
      // A tier without the bonus grants nothing.
      [at(86_520).toISOString(), false],
    ]);
  });

  test('skips players that are not ours', async () => {
    await processRaw({
      text: '@ortusss: Lv.9 Легенда (100/50000xp) | 🎣 Вудка Посейдона',
      at: at(0),
    });
    await processRaw({
      text: '@ortusss: Lv.9 Легенда (200/50000xp) | 🎣 Вудка Посейдона',
      at: at(10),
    });

    expect(reconciliations.findByPlayer('@ortusss')).toEqual([]);
  });
});
