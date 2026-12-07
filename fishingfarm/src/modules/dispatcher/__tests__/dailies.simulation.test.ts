import { afterEach, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

// Simulates more than a day's end; a slow CI runner needs over the default 5 s.
const TEST_TIMEOUT_MS = 30_000;
const FIRST = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const SECOND = {
  id: '@teammate_one',
  login: 'teammate_one',
  twitchUserId: '9000000001',
};
const DAILY_TEXTS = /^(?:бонус|!бажання|дейлі)/u;
const ONE_DAY = ['бонус', '!бажання', 'дейлі', 'дейлі 2'];
// 10:00 in Warsaw on the next day, which is summer time.
const NEXT_MORNING = Date.parse('2026-10-20T08:00:00.000Z');

let simulation: Simulation;

afterEach(() => simulation.close());

const dailyTexts = (playerId: string): string[] =>
  simulation.texts(playerId).filter((text) => DAILY_TEXTS.test(text));

const started = (...playerIds: string[]): boolean =>
  playerIds.every(
    (playerId) => simulation.startupState(playerId) === StartupState.Completed,
  );

test(
  'collects each daily once a day and takes the cheapest quest',
  async () => {
    simulation = await Simulation.create([
      { ...FIRST, game: { location: GameLocation.Shore } },
    ]);

    await simulation.runUntil(() => started(FIRST.id), 180);
    await simulation.runFor(60);

    expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);
    expect(simulation.game.player(FIRST.login).quest).toBe('Спіймай 5 Бичків');

    await simulation.runFor(10 * 60);

    expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);

    simulation.game.newDay();
    simulation.clockMs = NEXT_MORNING - 60_000;
    await simulation.runFor(30);

    expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);

    await simulation.runFor(90);

    expect(dailyTexts(FIRST.id)).toEqual([...ONE_DAY, ...ONE_DAY]);
  },
  TEST_TIMEOUT_MS,
);

test('takes the cheapest quest from offers posted without an addressee', async () => {
  simulation = await Simulation.create([
    {
      ...FIRST,
      game: { location: GameLocation.Shore, addressedOffers: false },
    },
  ]);

  await simulation.runUntil(() => started(FIRST.id), 180);
  await simulation.runFor(60);

  expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);
  expect(simulation.game.player(FIRST.login).quest).toBe('Спіймай 5 Бичків');
});

test('counts dailies done by hand and asks only for the rest', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
  ]);

  await simulation.runUntil(() => started(FIRST.id), 180);
  // Claimed by hand before Dailies, started on the next step, asks for it.
  await simulation.say(FIRST.login, 'бонус');
  await simulation.runFor(60);

  expect(dailyTexts(FIRST.id)).toEqual(['!бажання', 'дейлі', 'дейлі 2']);
});

test('gives each player its own dailies', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    { ...SECOND, game: { location: GameLocation.Shore } },
  ]);

  await simulation.runUntil(() => started(FIRST.id, SECOND.id), 300);
  await simulation.runFor(2 * 60);

  expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);
  expect(dailyTexts(SECOND.id)).toEqual(ONE_DAY);
  expect(simulation.game.player(SECOND.login).quest).toBe('Спіймай 5 Бичків');
});

test('takes its own quest when another player gets offers right after', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    { ...SECOND, game: { location: GameLocation.Shore } },
  ]);
  await simulation.runUntil(
    () => simulation.texts(FIRST.id).includes('дейлі'),
    300,
  );

  // Answered in the same tick as the first player's ask, so the newest offers
  // are someone else's when the first player picks one.
  await simulation.say(SECOND.login, 'дейлі', simulation.clockMs - 1_000);
  await simulation.runFor(60);

  expect(dailyTexts(FIRST.id)).toEqual(ONE_DAY);
  expect(simulation.game.player(FIRST.login).quest).toBe('Спіймай 5 Бичків');
});
