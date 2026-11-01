import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  FishCatchesRepository,
  PlayersRepository,
  type FishCatchRow,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import {
  achievementsReply,
  AQUARIUM_KINDS,
  AQUARIUM_PARTS,
  aquariumSummary,
  SMALL_AQUARIUM_KINDS,
  smallAchievementsReply,
  smallAquariumSummary,
} from '../../testing/fish-chat-lines.js';
import { createRawMessageProcessor } from '../../testing/raw-message-processor.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const BOT = {
  id: '@linenmornings',
  login: 'linenmornings',
  twitchUserId: '9000000001',
};
const T0 = Date.parse('2026-11-01T10:00:00.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const SOM_CATCH =
  '🎣 @gazdazubb зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38';

describe('fish catch counting', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let fishCatches: FishCatchesRepository;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  const askAquarium = async (
    startSeconds: number,
    parts: readonly string[] = AQUARIUM_PARTS,
  ): Promise<void> => {
    await processRaw({
      text: aquariumSummary(PLAYER.login),
      at: at(startSeconds),
    });

    for (const [index, part] of parts.entries()) {
      await processRaw({
        text: part,
        at: at(startSeconds + 0.1 * (index + 1)),
      });
    }
  };

  const row = (name: string): FishCatchRow | undefined =>
    fishCatches.list(PLAYER.id).find((entry) => entry.fish_name === name);

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    fishCatches = new FishCatchesRepository(db);
    processRaw = createRawMessageProcessor({
      db,
      now: () => at(60),
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('seeds the tier over the aquarium kinds', async () => {
    await processRaw({ text: achievementsReply(PLAYER.login), at: at(0) });
    await askAquarium(1);

    const rows = fishCatches.list(PLAYER.id);

    expect(rows).toHaveLength(AQUARIUM_KINDS);
    expect(rows.reduce((sum, entry) => sum + entry.count, 0)).toBe(15_000);
    expect(row('Бичок')).toEqual(
      expect.objectContaining({
        count: 14_931,
        emoji: '🐟',
        aquarium_group: 'standard',
        notes: `estimate, cutoff ${at(60).toISOString()} (досягнення 🎣Титан(15k🐟))`,
      }),
    );
    expect(row('Тропічний Окунь')?.aquarium_group).toBe('ep1');
    expect(row("Сяйво-в'юн")?.aquarium_group).toBe('lanterns');
    expect(fishCatches.isSeeded(PLAYER.id)).toBe(true);
  });

  test('seeds a short collection from its summary alone', async () => {
    new PlayersRepository(db).ensure(BOT);
    await processRaw({ text: smallAchievementsReply(BOT.login), at: at(0) });
    await processRaw({ text: smallAquariumSummary(BOT.login), at: at(1) });

    const rows = fishCatches.list(BOT.id);

    expect(rows).toHaveLength(SMALL_AQUARIUM_KINDS);
    expect(rows.reduce((sum, entry) => sum + entry.count, 0)).toBe(500);
    expect(rows.find((entry) => entry.fish_name === 'Бичок')).toEqual(
      expect.objectContaining({
        count: 472,
        aquarium_group: 'standard',
        notes: `estimate, cutoff ${at(60).toISOString()} (досягнення 🎣Майстер(500🐟))`,
      }),
    );
    expect(fishCatches.isSeeded(BOT.id)).toBe(true);
    expect(fishCatches.list(PLAYER.id)).toEqual([]);
  });

  test('joins parts that arrive out of order', async () => {
    await processRaw({ text: achievementsReply(PLAYER.login), at: at(0) });
    await askAquarium(1, [
      AQUARIUM_PARTS[2] ?? '',
      AQUARIUM_PARTS[0] ?? '',
      AQUARIUM_PARTS[1] ?? '',
    ]);

    expect(fishCatches.list(PLAYER.id)).toHaveLength(AQUARIUM_KINDS);
  });

  test('does not seed without an achievements reply', async () => {
    await askAquarium(1);

    expect(fishCatches.isSeeded(PLAYER.id)).toBe(false);
    expect(fishCatches.list(PLAYER.id)).toEqual([]);
  });

  test('adds live catches on top of the seed, each message once', async () => {
    await processRaw({ text: achievementsReply(PLAYER.login), at: at(0) });
    await askAquarium(1);
    await processRaw({ text: SOM_CATCH, at: at(10), id: 'catch-som' });
    await processRaw({ text: SOM_CATCH, at: at(10), id: 'catch-som' });

    expect(row('Сом')).toEqual(
      expect.objectContaining({
        count: 2,
        rarity: 'regular',
        max_fur: 225,
        max_xp: 34,
      }),
    );
  });

  test('counts a new kind once and fills its section on the next aquarium', async () => {
    await processRaw({
      text: '🎣 @gazdazubb зловив 🌴 Мангровий Бичок! +520 хутро! Рідкісна риба! 🌟 (+40xp) ⏳12:00',
      at: at(0),
    });
    await processRaw({
      text: '🐠 @gazdazubb НОВИЙ ВИД для акваріуму: 🌴 Мангровий Бичок! (40/69) 🏛️',
      at: at(0.2),
    });

    expect(row('Мангровий Бичок')).toEqual(
      expect.objectContaining({
        count: 1,
        rarity: 'rare',
        aquarium_group: null,
      }),
    );

    await askAquarium(5);

    expect(row('Мангровий Бичок')).toEqual(
      expect.objectContaining({ count: 1, aquarium_group: 'ep1', notes: null }),
    );
    expect(fishCatches.list(PLAYER.id)).toHaveLength(1);
  });

  test('ignores other people and trash', async () => {
    await processRaw({
      text: '🎣 @somebody_else зловив 🐟 Сом! +225 хутро (+34xp) ⏳17:38',
      at: at(0),
    });
    await processRaw({
      text: '🎣 @gazdazubb витягнув 🥾 Старий чобіт! +5 хутро 😅 ⏳17:40',
      at: at(1),
    });

    expect(fishCatches.list(PLAYER.id)).toEqual([]);
    expect(fishCatches.list('@somebody_else')).toEqual([]);
  });
});
