import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { PlayersRepository } from '../../../infra/db/repositories/players-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../message-scheduler.js';

const T0 = Date.parse('2026-10-22T10:00:00.000Z');
const MAIN = '@gazdazubb';
const BOT = '@teammate_one';

describe('outbox with several players', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let clock: number;
  let scheduler: MessageScheduler;

  const queue = (playerId: string, message: string): string =>
    scheduler.urgent.appendMessage({ message, playerId });

  beforeEach(() => {
    db = createInMemoryDatabase();
    const players = new PlayersRepository(db);
    players.ensure({ login: MAIN, twitchUserId: '1' });
    players.ensure({ login: BOT, twitchUserId: '2' });
    clock = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => clock);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('each player sends within the same second', async () => {
    queue(MAIN, 'інв');
    queue(BOT, 'інв');
    queue(MAIN, 'погода');

    const main = await scheduler.claimNext(MAIN);
    const bot = await scheduler.claimNext(BOT);

    expect(main?.playerId).toBe(MAIN);
    expect(bot?.playerId).toBe(BOT);
    expect(scheduler.millisecondsUntilNextAttempt(MAIN)).toBe(2_000);
    expect(scheduler.millisecondsUntilNextAttempt(BOT)).toBe(2_000);
  });

  test('a player claims only its own commands, and the main one unowned rows', async () => {
    queue(BOT, 'інв');
    scheduler.emergency.appendMessage('answer');

    expect((await scheduler.claimNext(MAIN))?.message).toBe('answer');
    expect(await scheduler.claimNext(MAIN)).toBeNull();
    expect((await scheduler.claimNext(BOT))?.message).toBe('інв');
  });

  test('applies the duplicate rule per account', async () => {
    queue(MAIN, 'інв');
    const first = await scheduler.claimNext(MAIN);
    scheduler.markSent(first!);
    clock += 2_000;

    queue(BOT, 'інв');

    expect((await scheduler.claimNext(BOT))?.message).toBe('інв');
  });

  test("a player's pause holds only that player", async () => {
    queue(MAIN, 'інв');
    queue(BOT, 'інв');
    await scheduler.pauseUntil('fishing-police', new Date(clock + 60_000), BOT);

    expect(await scheduler.claimNext(BOT)).toBeNull();
    expect((await scheduler.claimNext(MAIN))?.playerId).toBe(MAIN);
    expect(scheduler.getPauseState(MAIN)).toEqual([]);
    expect(scheduler.getPauseState(BOT)).toMatchObject([
      { reason: 'fishing-police', playerId: BOT, scope: 'normal' },
    ]);

    await scheduler.resume('fishing-police', BOT);

    expect((await scheduler.claimNext(BOT))?.playerId).toBe(BOT);
  });

  test('a pause without a player holds everyone', async () => {
    queue(MAIN, 'інв');
    queue(BOT, 'інв');
    scheduler.pause('maintenance');

    expect(await scheduler.claimNext(MAIN)).toBeNull();
    expect(await scheduler.claimNext(BOT)).toBeNull();
  });

  test('the same reason can hold two players separately', async () => {
    await scheduler.pauseAllUntil(
      'fishing-mute-penalty',
      new Date(clock + 60_000),
      MAIN,
    );
    await scheduler.pauseAllUntil(
      'fishing-mute-penalty',
      new Date(clock + 120_000),
      BOT,
    );

    await scheduler.resume('fishing-mute-penalty', MAIN);

    expect(scheduler.getPauseState(MAIN)).toEqual([]);
    expect(scheduler.getPauseState(BOT)).toHaveLength(1);
  });

  test('inspects one player at a time, the main one by default', () => {
    queue(MAIN, 'інв');
    queue(BOT, 'погода');

    expect(scheduler.inspect().nextCandidate?.message).toBe('інв');
    expect(scheduler.inspect(BOT).nextCandidate?.message).toBe('погода');
  });
});
