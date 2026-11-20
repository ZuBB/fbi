import { afterEach, describe, expect, test } from 'bun:test';

import { ResultReason } from '../../command-slot/command-result.js';
import { StartupState } from '../lifecycle.js';
import { RunStatus, type Run } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const BODY = new Set([
  'виплисти',
  'повернутись',
  'р',
  'збирати',
  'копати',
  'стоп',
]);

const startupCompleted = (simulation: Simulation): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

const bodySince = (simulation: Simulation, since: number): string[] =>
  simulation.sent
    .slice(since)
    .map((entry) => entry.text)
    .filter((text) => BODY.has(text));

const runOf = (simulation: Simulation, drillId: string): Run | undefined =>
  simulation.runs(PLAYER.id).find((run) => run.drillId === drillId);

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
    // A failed startup starts no background drill either.
    expect(simulation.runs(PLAYER.id).map((run) => run.drillId)).toEqual([
      'initial',
    ]);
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

  test('keeps a blocking drill chosen during startup and adds no other blocking one', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);

    expect(
      simulation.service.control.start('early', 'guild-xp-mining'),
    ).toMatchObject({ ok: true });
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runFor(3);

    expect(simulation.activeRun(PLAYER.id, 'guild-xp-mining')?.status).toBe(
      RunStatus.Running,
    );
    expect(
      simulation.activeRun(PLAYER.id, 'aggressive-fishing'),
    ).toBeUndefined();
  });

  test('rejects starting a drill again while it is still stopping', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runFor(2);

    simulation.service.control.start('switch', 'guild-xp-mining');
    expect(
      simulation.service.control.start('back', 'aggressive-fishing'),
    ).toMatchObject({ ok: false });

    await simulation.runFor(2);
    expect(
      simulation.service.control.start('later', 'aggressive-fishing'),
    ).toMatchObject({ ok: true });
  });

  test('switches blocking drills through the stop sequence', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');
    await simulation.runUntil(
      () => simulation.activeRun(PLAYER.id, 'scouting') !== undefined,
      60,
    );
    // Relocating and reading buffs shorten the rod cooldown the world expects,
    // while the fake game keeps its rods on a fixed one.
    simulation.service.control.stop('no-scouting', 'scouting');
    simulation.service.control.stop('no-intelligence', 'intelligence');
    await simulation.runFor(30);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Sea,
    );

    const sentBefore = simulation.sent.length;
    expect(
      simulation.service.control.start('switch-1', 'guild-xp-mining'),
    ).toMatchObject({ ok: true });
    await simulation.runUntil(
      () => bodySince(simulation, sentBefore).length >= 5,
      15 * 60,
    );

    const body = bodySince(simulation, sentBefore);
    // The stop sequence returns first; then the mining round starts.
    expect(body.slice(0, 5)).toEqual([
      'повернутись',
      'р',
      'копати',
      'р',
      'збирати',
    ]);
    expect(
      simulation.activeRun(PLAYER.id, 'aggressive-fishing'),
    ).toBeUndefined();
    expect(simulation.activeRun(PLAYER.id, 'guild-xp-mining')?.status).toBe(
      RunStatus.Running,
    );
  });

  test.each([
    ['guild-xp-mining', GameLocation.Mine, 'стоп'],
    ['aggressive-fishing', GameLocation.Sea, 'повернутись'],
  ])(
    'stops %s in the %s by bringing the player ashore',
    async (drillId, location, stopText) => {
      simulation = await Simulation.create([
        { ...PLAYER, game: { location: GameLocation.Shore } },
      ]);
      simulation.service.control.start('go', drillId);
      await simulation.runUntil(() => startupCompleted(simulation), 60);
      await simulation.runUntil(
        () => simulation.game.player(PLAYER.login).location === location,
        10 * 60,
      );
      await simulation.runFor(2);
      const since = simulation.sent.length;

      simulation.service.control.stop('stop', drillId);
      await simulation.runFor(10);

      expect(bodySince(simulation, since)).toEqual([stopText]);
      expect(simulation.game.player(PLAYER.login).location).toBe(
        GameLocation.Shore,
      );
      expect(runOf(simulation, drillId)?.status).toBe(RunStatus.Stopped);
    },
  );

  test.each([
    ['guild-xp-mining', 'стоп', 35],
    ['aggressive-fishing', 'повернутись', 5],
  ])(
    'stops %s ashore after sending %s anyway',
    async (drillId, stopText, seconds) => {
      simulation = await Simulation.create([
        { ...PLAYER, game: { location: GameLocation.Shore } },
      ]);
      await simulation.runUntil(() => startupCompleted(simulation), 60);
      await simulation.runFor(2);
      const since = simulation.sent.length;

      simulation.service.control.start('go', drillId);
      simulation.service.control.stop('stop', drillId);
      // The game refuses a return ashore, but leaves 'стоп' unanswered until
      // the reply timeout.
      await simulation.runFor(seconds);

      expect(bodySince(simulation, since)).toEqual([stopText]);
      expect(simulation.game.player(PLAYER.login).location).toBe(
        GameLocation.Shore,
      );
      expect(runOf(simulation, drillId)?.status).toBe(RunStatus.Stopped);
    },
  );

  test('cuts a mine trip short when switching to aggressive fishing', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('guild', 'guild-xp-mining');
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runUntil(
      () => simulation.game.player(PLAYER.login).location === GameLocation.Mine,
      10 * 60,
    );
    await simulation.runFor(2);
    const since = simulation.sent.length;

    simulation.service.control.start('fish', 'aggressive-fishing');
    await simulation.runUntil(
      () => bodySince(simulation, since).length >= 2,
      60,
    );

    expect(bodySince(simulation, since)).toEqual(['стоп', 'виплисти']);
    expect(simulation.activeRun(PLAYER.id, 'aggressive-fishing')?.status).toBe(
      RunStatus.Running,
    );
  });

  test('returns a full boat and sails again', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore, capacity: 2 } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');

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
    simulation.service.control.start('scout', 'scouting');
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

    const first = simulation.service.control.start('again', 'guild-xp-mining');
    const retried = simulation.service.control.start(
      'again',
      'guild-xp-mining',
    );
    const reused = simulation.service.control.stop('again', 'guild-xp-mining');

    expect(first).toMatchObject({ ok: true });
    expect(retried).toEqual(first);
    expect(reused).toMatchObject({ ok: false });
    expect(
      simulation
        .runs(PLAYER.id)
        .filter((run) => run.drillId === 'guild-xp-mining'),
    ).toHaveLength(1);
  });

  test('neither starts nor auto-starts the placeholder drills', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runFor(2);

    expect(
      simulation.service.control.start('gardening', 'gardening'),
    ).toMatchObject({ ok: false });
    expect(
      simulation.runs(PLAYER.id).filter((run) => run.drillId === 'gardening'),
    ).toEqual([]);
  });

  test('starts a drill that takes options by hand only, and checks them', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    await simulation.runUntil(() => startupCompleted(simulation), 60);
    await simulation.runFor(2);

    const { control } = simulation.service;
    const options = {
      expedition: 'ruins',
      until: { kind: 'count', count: 2 },
    };

    expect(simulation.activeRun(PLAYER.id, 'expeditioning')).toBeUndefined();
    expect(
      control.start('bad', 'expeditioning', undefined, { expedition: 'moon' }),
    ).toEqual({ ok: false, error: 'Unknown expedition: "moon"' });
    expect(
      control.start('fish', 'aggressive-fishing', undefined, options),
    ).toEqual({ ok: false, error: 'Aggressive fishing takes no options' });

    const started = control.start('go', 'expeditioning', undefined, options);

    expect(started).toMatchObject({ ok: true });
    // The options are part of the request: a retry must carry the same ones.
    expect(control.start('go', 'expeditioning', undefined, options)).toEqual(
      started,
    );
    expect(control.start('go', 'expeditioning')).toMatchObject({ ok: false });
    expect(
      simulation.activeRun(PLAYER.id, 'expeditioning')?.memory,
    ).toMatchObject({ options, launched: 0, collected: 0 });
  });

  test('marks a reply ambiguous when the same account typed a command by hand', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('fish', 'aggressive-fishing');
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
