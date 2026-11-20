import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  observations,
  PlayersRepository,
  seaBosses,
  seaBossHits,
  seaBossHitsStats,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { SeaBossOutcome } from '../../../../shared/protocol/sea-boss.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { createRawMessageProcessor } from '../../testing/raw-message-processor.js';

const T0 = Date.parse('2026-11-20T10:10:20.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const iso = (seconds: number): string => at(seconds).toISOString();

// Shaped like production chat on 2026-11-14 and 2026-11-20.
const OCTOPUS_APPEARS =
  '🐙 Гігантський Восьминіг АТАКУЄ! HP: 2500 | У вас 15 хвилин! Пишіть !атака ⚔️';
// plainvale's last hit, for 320, killed it and got no hit reply.
const OCTOPUS_BEATEN =
  '🐙 Гігантський Восьминіг ПЕРЕМОЖЕНИЙ! 🎉 Учасники (3) отримали по 800💰! Топ: @gazdazubb: 1670шк | @plainvale: 775шк | @stranger: 100шк';
const SERPENT_APPEARS =
  '🐉 Морський Змій АТАКУЄ! HP: 12500 | У вас 15 хвилин! Пишіть !атака ⚔️';
const SERPENT_FLED =
  '🐉 Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀';

const hitLine = (
  marker: string,
  login: string,
  damage: number,
  left: number,
  full: number,
): string =>
  `⚔️ @${login} атакує ${marker} на ${damage} шкоди! HP: ${left}/${full} (${Math.round((left / full) * 100)}%)`;
const octopusHit = (login: string, damage: number, left: number): string =>
  hitLine('🐙', login, damage, left, 2500);
const serpentHit = (login: string, damage: number, left: number): string =>
  hitLine('🐉', login, damage, left, 12500);

describe('sea boss tracking', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  beforeEach(() => {
    db = createInMemoryDatabase();
    const players = new PlayersRepository(db);
    players.ensure({ login: 'gazdazubb', twitchUserId: '1' });
    players.ensure({ login: 'plainvale', twitchUserId: '2' });
    processRaw = createRawMessageProcessor({
      db,
      now: () => at(0),
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  const bossRows = (): (typeof seaBosses.$inferSelect)[] =>
    db.select().from(seaBosses).orderBy(seaBosses.id).all();
  const hitRows = (): (typeof seaBossHits.$inferSelect)[] =>
    db.select().from(seaBossHits).orderBy(seaBossHits.id).all();
  const statsRows = (): Omit<typeof seaBossHitsStats.$inferSelect, 'id'>[] =>
    db
      .select()
      .from(seaBossHitsStats)
      .orderBy(seaBossHitsStats.id)
      .all()
      .map(({ id: _id, ...row }) => row);

  test('sums a won fight into stats once, with the killing blow', async () => {
    const lines = [
      { text: OCTOPUS_APPEARS, at: at(0), id: 'appears' },
      { text: octopusHit('gazdazubb', 370, 2130), at: at(5), id: 'hit-1' },
      { text: octopusHit('plainvale', 155, 1975), at: at(5), id: 'hit-2' },
      { text: octopusHit('stranger', 100, 1875), at: at(6), id: 'hit-3' },
      { text: octopusHit('gazdazubb', 400, 1475), at: at(20), id: 'hit-4' },
      { text: octopusHit('plainvale', 300, 1175), at: at(30), id: 'hit-5' },
      { text: octopusHit('gazdazubb', 900, 275), at: at(40), id: 'hit-6' },
      { text: OCTOPUS_BEATEN, at: at(47), id: 'beaten' },
    ];
    // The second pass is a replay: nothing may change.
    for (const line of [...lines, ...lines]) await processRaw(line);

    expect(bossRows()).toEqual([
      {
        id: 1,
        message_id: 'appears',
        kind: 'giant-octopus',
        hp: 2500,
        appeared_at: iso(0),
        stated_seconds: 900,
        lived_seconds: 47,
        outcome: SeaBossOutcome.Defeated,
      },
    ]);
    expect(statsRows()).toEqual([
      {
        sea_boss_id: 1,
        player: 'gazdazubb',
        total_hits: 3,
        total_damage: 1670,
        avg_damage: 556.7,
        min_damage: 370,
        max_damage: 900,
      },
      {
        sea_boss_id: 1,
        player: 'plainvale',
        total_hits: 3,
        total_damage: 775,
        avg_damage: 258.3,
        min_damage: 155,
        max_damage: 320,
      },
      {
        sea_boss_id: 1,
        player: 'stranger',
        total_hits: 1,
        total_damage: 100,
        avg_damage: 100,
        min_damage: 100,
        max_damage: 100,
      },
    ]);
    expect(hitRows()).toEqual([]);
  });

  test('keeps the hits of a fight still going on', async () => {
    await processRaw({ text: OCTOPUS_APPEARS, at: at(0), id: 'appears' });
    await processRaw({
      text: octopusHit('stranger', 100, 2400),
      at: at(5),
      id: 'hit-1',
    });

    expect(bossRows()).toEqual([
      expect.objectContaining({
        outcome: SeaBossOutcome.Active,
        lived_seconds: null,
      }),
    ]);
    expect(hitRows()).toEqual([
      {
        id: 1,
        sea_boss_id: 1,
        message_id: 'hit-1',
        player: 'stranger',
        damage: 100,
      },
    ]);
    expect(statsRows()).toEqual([]);
  });

  test('records a flight with how long it lived against its claim', async () => {
    await processRaw({ text: SERPENT_APPEARS, at: at(0), id: 'appears' });
    await processRaw({
      text: serpentHit('gazdazubb', 383, 12117),
      at: at(60),
      id: 'hit-1',
    });
    await processRaw({ text: SERPENT_FLED, at: at(900), id: 'fled' });
    // A second flight broadcast, as on 2026-07-09, changes nothing.
    await processRaw({
      text: SERPENT_FLED.replace('33%', '0%'),
      at: at(900),
      id: 'fled-again',
    });

    expect(bossRows()).toEqual([
      expect.objectContaining({
        kind: 'sea-serpent',
        hp: 12500,
        stated_seconds: 900,
        lived_seconds: 900,
        outcome: SeaBossOutcome.Fled,
      }),
    ]);
    expect(statsRows()).toEqual([
      {
        sea_boss_id: 1,
        player: 'gazdazubb',
        total_hits: 1,
        total_damage: 383,
        avg_damage: 383,
        min_damage: 383,
        max_damage: 383,
      },
    ]);
    expect(hitRows()).toEqual([]);
  });

  test('sums a boss whose end was never seen once the next one comes', async () => {
    await processRaw({ text: SERPENT_APPEARS, at: at(0), id: 'serpent' });
    await processRaw({
      text: serpentHit('gazdazubb', 383, 12117),
      at: at(60),
      id: 'hit-1',
    });
    await processRaw({
      text: OCTOPUS_APPEARS,
      at: at(4 * 3600),
      id: 'octopus',
    });

    expect(
      bossRows().map(({ message_id, outcome, lived_seconds }) => ({
        message_id,
        outcome,
        lived_seconds,
      })),
    ).toEqual([
      {
        message_id: 'serpent',
        outcome: SeaBossOutcome.Unknown,
        lived_seconds: null,
      },
      {
        message_id: 'octopus',
        outcome: SeaBossOutcome.Active,
        lived_seconds: null,
      },
    ]);
    expect(statsRows()).toEqual([
      expect.objectContaining({ player: 'gazdazubb', total_damage: 383 }),
    ]);
    expect(hitRows()).toEqual([]);
  });

  test('leaves the boss alone when an end names another one', async () => {
    await processRaw({ text: OCTOPUS_APPEARS, at: at(0) });
    await processRaw({ text: octopusHit('stranger', 100, 2400), at: at(5) });
    await processRaw({ text: SERPENT_FLED, at: at(900) });

    expect(bossRows()).toEqual([
      expect.objectContaining({
        outcome: SeaBossOutcome.Active,
        lived_seconds: null,
      }),
    ]);
    expect(hitRows()).toHaveLength(1);
  });

  test('stores what each sea boss line means in its observation', async () => {
    await processRaw({ text: OCTOPUS_APPEARS, at: at(0), id: 'appears' });

    expect(
      db
        .select()
        .from(observations)
        .all()
        .map(({ type, meaning }) => ({
          type,
          meaning: meaning ? JSON.parse(meaning) : null,
        })),
    ).toEqual([
      {
        type: BotsMessageType.SEA_MONSTER,
        meaning: { name: 'Гігантський Восьминіг', hp: 2500, minutes: 15 },
      },
    ]);
  });
});
