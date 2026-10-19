import { afterEach, describe, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = { id: '1392174604', login: 'gazdazubb' };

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

    expect(simulation.texts().slice(0, 7)).toEqual([
      'виплисти',
      'повернутись',
      '!погода',
      'бафивсе',
      'човен',
      'профіль',
      'інв',
    ]);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Shore,
    );
  });

  test('adopts the legacy automation once startup completes', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    await simulation.runFor(60);

    expect(simulation.activeRun(PLAYER.id, 'aggressive-fishing')?.status).toBe(
      RunStatus.Running,
    );
    expect(simulation.activeRun(PLAYER.id, 'scouting')?.status).toBe(
      RunStatus.Running,
    );
    expect(simulation.activeRun(PLAYER.id, 'intelligence')?.status).toBe(
      RunStatus.Running,
    );
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Sea,
    );
    expect(simulation.texts()).toContain('р');
    expect(simulation.texts()).toContain('розвідка');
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

    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );

    expect(simulation.texts().slice(0, 2)).toEqual(['виплисти', '!погода']);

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
