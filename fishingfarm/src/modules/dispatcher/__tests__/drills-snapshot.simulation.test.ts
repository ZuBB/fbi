import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { ObservationsRepository } from '../../../infra/db/index.js';
import type { DrillsSnapshot } from '../../../shared/protocol/drills.js';
import { WorldReader } from '../../world/read-player-world.js';
import { StartupState } from '../lifecycle.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const FIRST = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
  game: { location: GameLocation.Shore },
};
const SECOND = {
  id: '@teammate_one',
  login: 'teammate_one',
  twitchUserId: '9000000001',
  game: { location: GameLocation.Shore },
};
const PANEL_TICKS = 5;

const locations = (snapshot: DrillsSnapshot): (string | null)[] =>
  snapshot.players.map((player) => player.location);

// What an open panel asks for between two dispatcher steps.
const panelTicks = (simulation: Simulation): DrillsSnapshot[] =>
  Array.from({ length: PANEL_TICKS }, () =>
    simulation.service.control.snapshot(),
  );

const startupCompleted = (simulation: Simulation, playerId: string): boolean =>
  simulation.startupState(playerId) === StartupState.Completed;

describe('drills panel snapshot', () => {
  let simulation: Simulation;

  afterEach(() => {
    mock.restore();
    simulation.close();
  });

  test('reuses the place each step already read', async () => {
    simulation = await Simulation.create([FIRST, SECOND]);
    await simulation.runUntil(
      () =>
        startupCompleted(simulation, FIRST.id) &&
        startupCompleted(simulation, SECOND.id),
      300,
    );
    await simulation.runFor(2);
    const queries = spyOn(ObservationsRepository.prototype, 'latest');

    expect(panelTicks(simulation).map(locations)).toEqual(
      Array.from({ length: PANEL_TICKS }, () => ['shore', 'shore']),
    );
    expect(queries).not.toHaveBeenCalled();

    await simulation.say(FIRST.login, 'виплисти');
    await simulation.runFor(2);
    queries.mockClear();

    expect(locations(simulation.service.control.snapshot())).toEqual([
      'sea',
      'shore',
    ]);
    expect(queries).not.toHaveBeenCalled();
  });

  test('shows the profile each player last reported', async () => {
    simulation = await Simulation.create([
      { ...FIRST, game: { ...FIRST.game, extendedPrestige: 1 } },
      SECOND,
    ]);
    await simulation.runUntil(
      () =>
        startupCompleted(simulation, FIRST.id) &&
        startupCompleted(simulation, SECOND.id),
      300,
    );

    expect(
      simulation.service.control
        .snapshot()
        .players.map(({ profile }) => profile),
    ).toEqual([
      { level: 10, prestigeLevel: 23, extendedPrestigeLevel: 1, xp: 60677 },
      { level: 7, prestigeLevel: 0, extendedPrestigeLevel: 0, xp: 8245 },
    ]);
  });

  test('reads the place at most once per step while steps skip the world', async () => {
    simulation = await Simulation.create([FIRST]);
    await simulation.runUntil(() => startupCompleted(simulation, FIRST.id));
    // A paused player's steps read nothing, like a busy slot's.
    simulation.scheduler.pause('by-hand', FIRST.id);
    await simulation.tick();
    const worldReads = spyOn(WorldReader.prototype, 'read');
    const placeReads = spyOn(WorldReader.prototype, 'readPlace');

    expect(panelTicks(simulation).map(locations)).toEqual(
      Array.from({ length: PANEL_TICKS }, () => ['shore']),
    );
    expect(placeReads).toHaveBeenCalledTimes(1);

    await simulation.say(FIRST.login, 'виплисти');
    await simulation.runFor(2);

    expect(panelTicks(simulation).map(locations)).toEqual(
      Array.from({ length: PANEL_TICKS }, () => ['sea']),
    );
    expect(placeReads).toHaveBeenCalledTimes(2);
    expect(worldReads).not.toHaveBeenCalled();
  });
});
