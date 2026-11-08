import { afterEach, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation, START } from './support/simulation.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const BANK_TEXTS = /^(?:вклад|баланс)/u;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

let simulation: Simulation;

afterEach(() => simulation.close());

const bankTexts = (): string[] =>
  simulation.texts(PLAYER.id).filter((text) => BANK_TEXTS.test(text));

const started = (): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

const jumpTo = (atMs: number): void => {
  simulation.clockMs = atMs;
};

test('deposits, withdraws once matured, and deposits again after the cooldown', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore, fur: 390_462 } },
  ]);
  const player = simulation.game.player(PLAYER.login);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual(['вклад', 'баланс', 'вклад 350000 лок']);
  expect(player.fur).toBe(40_462);

  const maturesAt = player.deposit?.maturesAt ?? 0;

  jumpTo(maturesAt + 50_000);
  await simulation.runFor(5);

  expect(bankTexts()).toHaveLength(3);

  await simulation.runFor(30);

  expect(bankTexts().slice(3)).toEqual(['вклад забрати']);
  expect(player.fur).toBe(407_962);

  const reopensAt = player.bankReopensAt;

  jumpTo(reopensAt + 50_000);
  await simulation.runFor(5);

  expect(bankTexts()).toHaveLength(4);

  await simulation.runFor(30);

  expect(bankTexts().slice(4)).toEqual(['баланс', 'вклад 400000 лок']);
});

test('waits half an hour on a balance below 50k', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Shore, fur: 49_999 } },
  ]);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual(['вклад', 'баланс']);

  // The balance was read within the last minute, so it is asked again
  // between 29 and 30 minutes from here.
  const askedBy = simulation.clockMs;

  simulation.game.player(PLAYER.login).fur = 120_000;
  jumpTo(askedBy + 25 * MINUTE_MS);
  await simulation.runFor(5);

  expect(bankTexts()).toEqual(['вклад', 'баланс']);

  jumpTo(askedBy + 30 * MINUTE_MS);
  await simulation.runFor(30);

  expect(bankTexts()).toEqual([
    'вклад',
    'баланс',
    'баланс',
    'вклад 100000 лок',
  ]);
});

test('waits out a deposit that already runs', async () => {
  simulation = await Simulation.create([
    {
      ...PLAYER,
      game: {
        location: GameLocation.Shore,
        fur: 300_000,
        deposit: {
          amount: 200_000,
          payout: 210_000,
          maturesAt: START + 5 * HOUR_MS,
        },
      },
    },
  ]);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual(['вклад']);

  jumpTo(START + 5 * HOUR_MS + 50_000);
  await simulation.runFor(30);

  expect(bankTexts()).toEqual(['вклад', 'вклад забрати']);
});

// The drill does not expect to be at sea; a refusal there ends the run.
test('fails at once when the bank refuses at sea', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Sea, fur: 390_462 } },
  ]);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual(['вклад']);
  expect(
    simulation
      .runs(PLAYER.id)
      .filter((run) => run.drillId === 'banking')
      .map((run) => run.status),
  ).toEqual([RunStatus.Failed]);

  jumpTo(simulation.clockMs + HOUR_MS);
  await simulation.runFor(30);

  expect(bankTexts()).toEqual(['вклад']);
});
