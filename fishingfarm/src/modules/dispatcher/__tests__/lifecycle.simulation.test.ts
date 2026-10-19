import { afterEach, describe, expect, test } from 'bun:test';

import { ResultReason } from '../../command-slot/command-result.js';
import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = { id: '1392174604', login: 'gazdazubb' };
const BODY = new Set(['виплисти', 'повернутись', 'р', 'збирати', 'копати']);

const startupCompleted = (simulation: Simulation): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

describe('dispatcher lifecycle in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test('fails startup on an unanswered probe and never revives it', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore, silent: true } },
    ]);

    await simulation.runFor(179);
    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Running);

    await simulation.runFor(5);
    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Failed);
    expect(simulation.texts()).toEqual(['виплисти']);

    // The late answer updates the world but changes nothing else.
    simulation.game.player(PLAYER.login).silent = false;
    await simulation.say(PLAYER.login, 'виплисти');
    await simulation.runFor(30);

    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Failed);
    expect(
      simulation.service.control.start('r-1', 'aggressive-fishing'),
    ).toMatchObject({ ok: false });
    expect(simulation.texts()).toEqual(['виплисти']);
  });

  test('honors an inherited return before probing again after a restart', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    await simulation.runUntil(
      () =>
        (
          simulation.activeRun(PLAYER.id, 'initial')?.memory as {
            mustReturn?: boolean;
          }
        )?.mustReturn === true,
      30,
    );
    await simulation.boot();
    await simulation.runUntil(() => startupCompleted(simulation), 120);

    const runs = simulation
      .runs(PLAYER.id)
      .filter((run) => run.drillId === 'initial');
    expect(runs.map((run) => run.status).toSorted()).toEqual([
      RunStatus.Completed,
      RunStatus.Failed,
    ]);
    expect(simulation.texts().slice(0, 4)).toEqual([
      'виплисти',
      'повернутись',
      'виплисти',
      'повернутись',
    ]);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Shore,
    );
  });

  test('passes on a departure answered after the restart that interrupted it', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    // The probe goes out; the bot restarts before its reply is processed.
    await simulation.runUntil(() => simulation.texts().length === 1, 5);
    await simulation.boot();
    await simulation.runUntil(() => startupCompleted(simulation), 400);

    expect(simulation.texts().slice(0, 4)).toEqual([
      'виплисти',
      'повернутись',
      'виплисти',
      'повернутись',
    ]);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Shore,
    );
  });

  test('returns a full boat and sails again', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore, capacity: 2 } },
    ]);

    const body = (): string[] =>
      simulation.texts().filter((text) => BODY.has(text));
    await simulation.runUntil(
      () => body().filter((text) => text === 'виплисти').length >= 3,
      20 * 60,
    );
    const sent = body();
    const firstSale = sent.indexOf('повернутись', 2);
    expect(sent.slice(firstSale - 2, firstSale + 2)).toEqual([
      'р',
      'р',
      'повернутись',
      'виплисти',
    ]);
  });

  test('sends nothing during a pause and resumes after it', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runFor(30);
    const sentBefore = simulation.sent.length;

    await simulation.scheduler.pauseUntil(
      'fishing-police',
      new Date(simulation.clockMs + 120_000),
    );
    await simulation.runFor(118);
    expect(simulation.sent.length).toBe(sentBefore);

    await simulation.runFor(400);
    expect(simulation.sent.length).toBeGreaterThan(sentBefore);
  });

  test('replays retried control requests instead of running them twice', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runFor(2);
    expect(
      simulation.service.control.stop('stop-scouting', 'scouting'),
    ).toMatchObject({ ok: true });

    const first = simulation.service.control.start('again', 'scouting');
    const retried = simulation.service.control.start('again', 'scouting');
    const reused = simulation.service.control.stop('again', 'scouting');

    expect(first).toMatchObject({ ok: true });
    expect(retried).toEqual(first);
    expect(reused).toMatchObject({ ok: false });
    expect(
      simulation.runs(PLAYER.id).filter((run) => run.drillId === 'scouting'),
    ).toHaveLength(2);
  });

  test('marks a reply ambiguous when the same account typed a command by hand', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runUntil(
      () =>
        simulation.texts().filter((text) => text === 'виплисти').length === 2,
      60,
    );

    // Typed in the browser after our sail went out but before its reply.
    const sail = simulation.sent.at(-1)!;
    await simulation.say(PLAYER.login, 'гайд', sail.at + 100);
    await simulation.runFor(3);

    const results = simulation.results(PLAYER.id) as {
      command?: string;
      reason?: string;
    }[];
    expect(
      results.filter((result) => result?.command === 'sail').at(-1),
    ).toMatchObject({
      reason: ResultReason.Ambiguous,
    });
    // A sail the world can see succeeded is simply re-derived; fishing goes on.
    await simulation.runFor(30);
    expect(simulation.texts()).toContain('р');
  });

  test('backs off instead of spinning when every command is skipped', async () => {
    simulation = await Simulation.create(
      [{ ...PLAYER, game: { location: GameLocation.Shore } }],
      { dryRun: true },
    );

    await simulation.runFor(120);

    expect(simulation.startupState(PLAYER.id)).toBe(StartupState.Failed);
    expect(simulation.outboxStatuses()).toEqual(['skipped']);
  });
});
