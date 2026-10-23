import { afterEach, describe, expect, test } from 'bun:test';

import { DrillKind } from '../../drills/drill.js';
import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};

describe('startup in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test('probes from shore, undoes the departure, then refreshes information', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );

    expect(simulation.texts().slice(0, 4)).toEqual([
      'виплисти',
      'повернутись',
      'профіль',
      'інв',
    ]);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Shore,
    );
  });

  test('starts no other drill after startup', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );

    await simulation.runFor(5 * 60);

    expect(
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.kind !== DrillKind.Startup),
    ).toEqual([]);
  });

  test('a stopped blocking drill is not replaced by another', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');
    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );
    await simulation.runFor(5);
    simulation.service.control.stop('enough', 'aggressive-fishing');

    await simulation.runFor(5 * 60);

    expect(
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.kind === DrillKind.Blocking)
        .map((run) => [run.drillId, run.status]),
    ).toEqual([['aggressive-fishing', RunStatus.Stopped]]);
  });

  test('a drill started by hand resumes after a restart instead of starting again', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('mine', 'guild-xp-mining');
    await simulation.runUntil(
      () =>
        simulation.activeRun(PLAYER.id, 'guild-xp-mining')?.status ===
        RunStatus.Running,
      5 * 60,
    );

    await simulation.boot();
    await simulation.runFor(5 * 60);

    expect(
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.drillId === 'guild-xp-mining')
        .map((run) => run.status),
    ).toEqual([RunStatus.Running]);
  });

  test('treats a mine reply as a successful probe and waits for the return', async () => {
    simulation = await Simulation.create([
      {
        ...PLAYER,
        game: {
          location: GameLocation.Mine,
          activityEndsAt: Date.parse('2026-10-19T10:03:00.000Z'),
        },
      },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');

    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );

    expect(simulation.texts().slice(0, 2)).toEqual(['виплисти', 'профіль']);

    await simulation.runUntil(
      () => simulation.game.player(PLAYER.login).location === GameLocation.Sea,
      300,
    );

    // Nothing body-related was sent while the player was still in the mine.
    const sentBeforeReturn = simulation.sent.filter(
      (entry) => entry.at < Date.parse('2026-10-19T10:03:00.000Z'),
    );
    expect(sentBeforeReturn.map((entry) => entry.text)).not.toContain('р');
  });
});
