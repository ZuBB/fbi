import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  observations,
  PlayersRepository,
  SeaBossesRepository,
  seaBossHits,
  seaBosses,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { createRawMessageProcessor } from '../../testing/raw-message-processor.js';

const T0 = Date.parse('2026-11-20T10:10:20.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const iso = (seconds: number): string => at(seconds).toISOString();

// Raw lines from production chat on 2026-11-14 and 2026-11-20.
const OCTOPUS = '🐙 Гігантський Восьминіг';
const OCTOPUS_APPEARS = `${OCTOPUS} АТАКУЄ! HP: 3500 | У вас 15 хвилин! Пишіть !атака ⚔️`;
const OCTOPUS_BEATEN = `${OCTOPUS} ПЕРЕМОЖЕНИЙ! 🎉 Учасники (3) отримали по 800💰! Топ: @gazdazubb: 1673шк | @plainvale: 562шк | @stranger: 546шк`;
const SERPENT_APPEARS =
  '🐉 Морський Змій АТАКУЄ! HP: 12500 | У вас 15 хвилин! Пишіть !атака ⚔️';
const SERPENT_FLED =
  '🐉 Морський Змій ВТІК! 33% шкоди | Нагорода 1 бійцям (5+ ударів) | Штраф 1 ледарям (-1666💰) 💀';
const hitLine = (login: string, damage: number, left: number): string =>
  `⚔️ @${login} атакує 🐙 на ${damage} шкоди! HP: ${left}/3500 (${Math.round((left / 3500) * 100)}%)`;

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

  test('records an appearance, every hit and the win, once each', async () => {
    const lines = [
      { text: OCTOPUS_APPEARS, at: at(0), id: 'appears' },
      { text: hitLine('gazdazubb', 370, 3130), at: at(5), id: 'hit-1' },
      { text: hitLine('plainvale', 155, 2975), at: at(5), id: 'hit-2' },
      { text: hitLine('stranger', 100, 2875), at: at(6), id: 'hit-3' },
      { text: hitLine('gazdazubb', 400, 2475), at: at(26), id: 'hit-4' },
      { text: OCTOPUS_BEATEN, at: at(47), id: 'beaten' },
    ];
    for (const line of [...lines, ...lines]) await processRaw(line);

    expect(bossRows()).toEqual([
      expect.objectContaining({
        message_id: 'appears',
        name: 'Гігантський Восьминіг',
        marker: '🐙',
        announced_hp: 3500,
        announced_minutes: 15,
        appeared_at: iso(0),
        observed_hp: 3500,
        outcome: 'defeated',
        ended_at: iso(47),
        end_message_id: 'beaten',
        participants: 3,
        reward_each: 800,
        top_attackers: JSON.stringify([
          { login: 'gazdazubb', damage: 1673 },
          { login: 'plainvale', damage: 562 },
          { login: 'stranger', damage: 546 },
        ]),
        damage_percent: null,
      }),
    ]);
    expect(
      db
        .select()
        .from(seaBossHits)
        .orderBy(seaBossHits.id)
        .all()
        .map(({ message_id, player_login, player_id, damage, hp_left }) => ({
          message_id,
          player_login,
          player_id,
          damage,
          hp_left,
        })),
    ).toEqual([
      {
        message_id: 'hit-1',
        player_login: 'gazdazubb',
        player_id: '@gazdazubb',
        damage: 370,
        hp_left: 3130,
      },
      {
        message_id: 'hit-2',
        player_login: 'plainvale',
        player_id: '@plainvale',
        damage: 155,
        hp_left: 2975,
      },
      {
        message_id: 'hit-3',
        player_login: 'stranger',
        player_id: null,
        damage: 100,
        hp_left: 2875,
      },
      {
        message_id: 'hit-4',
        player_login: 'gazdazubb',
        player_id: '@gazdazubb',
        damage: 400,
        hp_left: 2475,
      },
    ]);
    expect(new SeaBossesRepository(db).listFighters(1)).toEqual([
      {
        playerLogin: 'gazdazubb',
        playerId: '@gazdazubb',
        hits: 2,
        damage: 770,
      },
      {
        playerLogin: 'plainvale',
        playerId: '@plainvale',
        hits: 1,
        damage: 155,
      },
      { playerLogin: 'stranger', playerId: null, hits: 1, damage: 100 },
    ]);
  });

  test('keeps the full health hits show apart from the announced one', async () => {
    await processRaw({
      text: OCTOPUS_APPEARS.replace('HP: 3500', 'HP: 2500'),
      at: at(0),
    });
    await processRaw({ text: hitLine('gazdazubb', 370, 3130), at: at(5) });

    expect(bossRows()).toEqual([
      expect.objectContaining({ announced_hp: 2500, observed_hp: 3500 }),
    ]);
  });

  test('records a flight with its rewards and fines', async () => {
    await processRaw({ text: SERPENT_APPEARS, at: at(0), id: 'appears' });
    await processRaw({ text: SERPENT_FLED, at: at(900), id: 'fled' });
    // A second flight broadcast, as on 2026-07-09, keeps the first.
    await processRaw({
      text: SERPENT_FLED.replace('33%', '0%'),
      at: at(900),
      id: 'fled-again',
    });

    expect(bossRows()).toEqual([
      expect.objectContaining({
        name: 'Морський Змій',
        marker: '🐉',
        outcome: 'fled',
        ended_at: iso(900),
        end_message_id: 'fled',
        damage_percent: 33,
        rewarded_fighters: 1,
        min_hits_for_reward: 5,
        penalized_idlers: 1,
        idler_penalty: 1666,
        participants: null,
        top_attackers: null,
      }),
    ]);
  });

  test('marks a boss whose end was never seen once the next one comes', async () => {
    await processRaw({ text: SERPENT_APPEARS, at: at(0), id: 'serpent' });
    await processRaw({
      text: OCTOPUS_APPEARS,
      at: at(4 * 3600),
      id: 'octopus',
    });

    expect(
      bossRows().map(({ message_id, outcome }) => ({ message_id, outcome })),
    ).toEqual([
      { message_id: 'serpent', outcome: 'unknown' },
      { message_id: 'octopus', outcome: 'active' },
    ]);
  });

  test('leaves the boss alone when an end names another one', async () => {
    await processRaw({ text: OCTOPUS_APPEARS, at: at(0) });
    await processRaw({ text: SERPENT_FLED, at: at(900) });

    expect(bossRows()).toEqual([
      expect.objectContaining({ outcome: 'active', ended_at: null }),
    ]);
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
        meaning: { name: 'Гігантський Восьминіг', hp: 3500, minutes: 15 },
      },
    ]);
  });
});
