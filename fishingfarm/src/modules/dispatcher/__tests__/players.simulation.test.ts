import { afterEach, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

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

let simulation: Simulation;

afterEach(() => simulation.close());

test('keeps two players in the same channel apart', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    {
      ...SECOND,
      game: {
        location: GameLocation.Mine,
        activityEndsAt: Date.parse('2026-10-19T10:04:00.000Z'),
      },
    },
  ]);
  simulation.service.control.start('fish-1', 'aggressive-fishing', FIRST.id);
  simulation.service.control.start('fish-2', 'aggressive-fishing', SECOND.id);

  await simulation.runUntil(
    () =>
      simulation.startupState(FIRST.id) === StartupState.Completed &&
      simulation.startupState(SECOND.id) === StartupState.Completed,
    180,
  );

  // Each player's probe was answered by its own reply.
  expect(simulation.texts(FIRST.id).slice(0, 2)).toEqual([
    'виплисти',
    'повернутись',
  ]);
  expect(simulation.texts(SECOND.id).slice(0, 2)).toEqual([
    'виплисти',
    'профіль',
  ]);

  await simulation.runFor(6 * 60);

  expect(simulation.game.player(FIRST.login).location).toBe(GameLocation.Sea);
  expect(simulation.game.player(SECOND.login).location).toBe(GameLocation.Sea);
  expect(
    simulation.sent.every(
      (entry) =>
        entry.playerId === FIRST.id ||
        entry.playerId === SECOND.id ||
        entry.playerId === null,
    ),
  ).toBe(true);
});

test('only the main player adopts the background drills; both fall back to mining', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    { ...SECOND, game: { location: GameLocation.Shore } },
  ]);

  await simulation.runUntil(
    () =>
      simulation.activeRun(FIRST.id, 'guild-xp-mining') !== undefined &&
      simulation.activeRun(SECOND.id, 'guild-xp-mining') !== undefined,
    300,
  );

  expect(simulation.activeRun(FIRST.id, 'scouting')).toBeDefined();
  expect(simulation.activeRun(FIRST.id, 'intelligence')).toBeDefined();
  expect(simulation.activeRun(SECOND.id, 'scouting')).toBeUndefined();
  expect(simulation.activeRun(SECOND.id, 'intelligence')).toBeUndefined();
});
