import { afterEach, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation, START } from './support/simulation.js';

// TEMPORARY: not @gazdazubb, whose banking is switched off in banking.drill.ts.
const PLAYER = {
  id: '@teammate_one',
  login: 'teammate_one',
  twitchUserId: '9000000001',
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

// The bank is shore work: at sea nothing is asked, not even the balance.
test('waits at sea without asking the bank', async () => {
  simulation = await Simulation.create([
    { ...PLAYER, game: { location: GameLocation.Sea, fur: 390_462 } },
  ]);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual([]);
  expect(simulation.activeRun(PLAYER.id, 'banking')?.status).toBe(
    RunStatus.Running,
  );
  expect(simulation.activeRun(PLAYER.id, 'banking')?.lastStep).toMatchObject({
    kind: 'wait',
    reason: 'Check the deposit: waiting for the shore',
  });
});

// A full boat brings the player ashore; the bank is done before fishing
// sails again.
test('banks at a landing before aggressive fishing sails again', async () => {
  simulation = await Simulation.create([
    {
      ...PLAYER,
      game: { location: GameLocation.Sea, load: 109, fur: 390_462 },
    },
  ]);
  const player = simulation.game.player(PLAYER.login);

  simulation.service.control.start('fish', 'aggressive-fishing');
  await simulation.runUntil(() => player.deposit !== null, 600);
  await simulation.runUntil(() => player.location === GameLocation.Sea, 60);

  const texts = simulation.texts(PLAYER.id);
  const landed = texts.lastIndexOf('повернутись');

  expect(landed).toBeGreaterThan(-1);
  expect(
    texts
      .slice(landed)
      .filter((text) => BANK_TEXTS.test(text) || /^(р|виплисти)$/u.test(text)),
  ).toEqual(['вклад', 'баланс', 'вклад 350000 лок', 'виплисти']);
  expect(player.fur).toBe(40_462);
});

// A matured deposit waits for the next landing instead of failing the run.
test('withdraws at the next landing a deposit that matured at sea', async () => {
  simulation = await Simulation.create([
    {
      ...PLAYER,
      game: {
        location: GameLocation.Sea,
        load: 109,
        fur: 10_000,
        deposit: { amount: 200_000, payout: 210_000, maturesAt: START - 1 },
      },
    },
  ]);
  const player = simulation.game.player(PLAYER.login);

  await simulation.runUntil(started, 180);
  await simulation.runFor(60);

  expect(bankTexts()).toEqual([]);

  simulation.service.control.start('fish', 'aggressive-fishing');
  await simulation.runUntil(() => player.deposit === null, 600);
  await simulation.runUntil(() => player.location === GameLocation.Sea, 60);

  const texts = simulation.texts(PLAYER.id);
  const afterLanding = texts.slice(texts.lastIndexOf('повернутись') + 1);

  expect(afterLanding.slice(0, 2)).toEqual(['вклад', 'вклад забрати']);
  expect(afterLanding).toContain('виплисти');
  expect(
    simulation
      .runs(PLAYER.id)
      .filter((run) => run.drillId === 'banking')
      .map((run) => run.status),
  ).toEqual([RunStatus.Running]);
});
