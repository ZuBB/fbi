import { afterEach, describe, expect, test } from 'bun:test';

import { commandExecutions } from '../../../infra/db/schema.js';
import { DrillKind } from '../../drills/drill.js';
import { StartupState } from '../lifecycle.js';
import { RunStatus, type Run } from '../run.types.js';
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

  test('starts every implemented background drill once startup completes', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runFor(1);

    expect(simulation.runs(PLAYER.id).map((run) => run.kind)).toEqual([
      DrillKind.Startup,
    ]);

    await simulation.runUntil(
      () => simulation.startupState(PLAYER.id) === StartupState.Completed,
      120,
    );
    await simulation.runFor(5 * 60);

    expect(
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.kind !== DrillKind.Startup)
        .toSorted((left, right) => left.drillId.localeCompare(right.drillId))
        .map((run) => [run.drillId, run.kind, run.status]),
    ).toEqual([
      ['banking', DrillKind.Nonblocking, RunStatus.Running],
      ['dailies', DrillKind.Nonblocking, RunStatus.Running],
      ['expeditioning', DrillKind.Nonblocking, RunStatus.Running],
      ['intelligence', DrillKind.Nonblocking, RunStatus.Running],
      ['scouting', DrillKind.Nonblocking, RunStatus.Running],
      ['sea-boss', DrillKind.Nonblocking, RunStatus.Running],
    ]);
  });

  test('a background drill stopped by hand stays stopped until the next boot', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    const statuses = (drillId: string): RunStatus[] =>
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.drillId === drillId)
        .map((run) => run.status)
        .toReversed();
    await simulation.runUntil(
      () => simulation.activeRun(PLAYER.id, 'scouting') !== undefined,
      120,
    );
    simulation.service.control.stop('quiet', 'scouting');

    await simulation.runFor(5 * 60);

    expect(statuses('scouting')).toEqual([RunStatus.Stopped]);

    await simulation.boot();
    await simulation.runFor(5 * 60);

    expect(statuses('scouting')).toEqual([
      RunStatus.Stopped,
      RunStatus.Running,
    ]);
    // One still active is resumed, not started again.
    expect(statuses('intelligence')).toEqual([RunStatus.Running]);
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

describe('startup when Twitch loses a command', () => {
  let simulation: Simulation;

  const startupRun = (): Run | undefined =>
    simulation.runs(PLAYER.id).find((run) => run.drillId === 'initial');

  const completeStartup = (): Promise<void> =>
    simulation.runUntil(
      () => simulation.startupState(PLAYER.id) !== StartupState.Running,
      120,
    );

  afterEach(() => simulation.close());

  test('resends a dropped probe and completes', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.dropNext('виплисти');

    await completeStartup();

    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Completed);
    expect(simulation.dropped.map((entry) => entry.text)).toEqual(['виплисти']);
    expect(simulation.texts().slice(0, 2)).toEqual(['виплисти', 'повернутись']);
  });

  test('sails once when only the confirmation was lost', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.loseAckNext('виплисти');

    await completeStartup();

    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Completed);
    expect(simulation.duplicates.map((entry) => entry.text)).toEqual([
      'виплисти',
    ]);
    expect(simulation.texts().filter((text) => text === 'виплисти')).toEqual([
      'виплисти',
    ]);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Shore,
    );
  });

  test('fails once the probe and all three resends are lost', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.dropNext('виплисти', 4);

    await completeStartup();

    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Failed);
    expect(simulation.dropped).toHaveLength(4);
    expect(startupRun()?.reason).toBe('sail: uncertain');
  });

  test('issues every startup command in ensure mode', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    await completeStartup();

    expect(
      simulation.db
        .select({ request: commandExecutions.request })
        .from(commandExecutions)
        .all()
        .map((row) => JSON.parse(row.request).delivery),
    ).toEqual(['ensure', 'ensure', 'ensure', 'ensure']);
  });
});
