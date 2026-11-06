import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  FishCatchesRepository,
  PlayersRepository,
  type PlayerFishCatch,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import {
  AQUARIUM_PARTS,
  aquariumSummary,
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

  const row = (name: string): PlayerFishCatch | undefined =>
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

  test('counts a catch message once', async () => {
    await processRaw({ text: SOM_CATCH, at: at(10), id: 'catch-som' });
    await processRaw({ text: SOM_CATCH, at: at(10), id: 'catch-som' });

    expect(row('Сом')).toEqual(
      expect.objectContaining({
        count: 1,
        rarity: 'regular',
        max_fur: 225,
        max_xp: 34,
        notes: null,
      }),
    );
  });

  test('fills sections from parts that arrive out of order', async () => {
    await processRaw({ text: SOM_CATCH, at: at(0) });
    await askAquarium(1, [
      AQUARIUM_PARTS[2] ?? '',
      AQUARIUM_PARTS[0] ?? '',
      AQUARIUM_PARTS[1] ?? '',
    ]);

    expect(row('Сом')?.aquarium_group).toBe('standard');
    expect(fishCatches.list(PLAYER.id)).toHaveLength(1);
  });

  test('fills sections from a short collection’s summary', async () => {
    new PlayersRepository(db).ensure(BOT);
    await processRaw({
      text: SOM_CATCH.replace(PLAYER.login, BOT.login),
      at: at(0),
    });
    await processRaw({ text: smallAquariumSummary(BOT.login), at: at(1) });

    expect(fishCatches.list(BOT.id)).toEqual([
      expect.objectContaining({ fish_name: 'Сом', aquarium_group: 'standard' }),
    ]);
    expect(fishCatches.list(PLAYER.id)).toEqual([]);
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

  test('ignores other people', async () => {
    await processRaw({
      text: '🎣 @somebody_else зловив 🐟 Сом! +225 хутро (+34xp) ⏳17:38',
      at: at(0),
    });
    await processRaw({
      text: '🎣 @somebody_else витягнув 🥾 Старий чобіт! +5 хутро 😅 ⏳17:40',
      at: at(1),
    });

    expect(fishCatches.list(PLAYER.id)).toEqual([]);
    expect(fishCatches.list('@somebody_else')).toEqual([]);
  });

  test('counts trash once under its own kind', async () => {
    const boot = '🎣 @gazdazubb витягнув 🥾 Старий чобіт! +5 хутро 😅 ⏳17:40';

    await processRaw({ text: boot, at: at(0), id: 'trash-1' });
    await processRaw({ text: boot, at: at(0), id: 'trash-1' });
    await processRaw({ text: boot, at: at(30), id: 'trash-2' });

    expect(fishCatches.list(PLAYER.id)).toEqual([
      expect.objectContaining({ fish_name: 'trash', count: 2, rarity: null }),
    ]);
  });
});
