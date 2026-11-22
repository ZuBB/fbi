import { afterEach, expect, test } from 'bun:test';

import { DrillKind } from '../../drills/drill.js';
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

test('every player starts only the background drills by itself', async () => {
  simulation = await Simulation.create([
    { ...FIRST, game: { location: GameLocation.Shore } },
    { ...SECOND, game: { location: GameLocation.Shore } },
  ]);

  await simulation.runUntil(
    () =>
      simulation.startupState(FIRST.id) === StartupState.Completed &&
      simulation.startupState(SECOND.id) === StartupState.Completed,
    300,
  );
  await simulation.runFor(5 * 60);

  for (const player of [FIRST, SECOND]) {
    expect(
      simulation
        .runs(player.id)
        .filter((run) => run.kind !== DrillKind.Startup)
        .toSorted((left, right) => left.drillId.localeCompare(right.drillId))
        .map((run) => [run.drillId, run.kind]),
    ).toEqual([
      ['banking', DrillKind.Nonblocking],
      ['dailies', DrillKind.Nonblocking],
      ['expeditioning', DrillKind.Nonblocking],
      ['intelligence', DrillKind.Nonblocking],
      ['scouting', DrillKind.Nonblocking],
      ['sea-boss', DrillKind.Nonblocking],
    ]);
  }
});
