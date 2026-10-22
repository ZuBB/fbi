import { afterEach, describe, expect, test } from 'bun:test';

import { StartupState } from '../lifecycle.js';
import { RunStatus } from '../run.types.js';
import { GameLocation } from './support/fake-game.js';
import { Simulation } from './support/simulation.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const DRILL = 'guild-xp-mining';
const ROUTINE = /^(повернутись|р|копати|збирати|інв|продати .+)$/u;

const startupCompleted = (simulation: Simulation): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

// What the drill sent after startup; background drills scout meanwhile.
const routine = (simulation: Simulation, since: number): string[] =>
  simulation.sent
    .slice(since)
    .map((entry) => entry.text)
    .filter((text) => ROUTINE.test(text));

describe('guild XP mining in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test('sells what each trip brought while away, keeping three worms', async () => {
    simulation = await Simulation.create([
      {
        ...PLAYER,
        game: {
          location: GameLocation.Sea,
          goods: new Map([
            ['Гриб', 10],
            ['Морква', 9],
            ['Ягоди', 4],
            ["Черв'як", 2],
          ]),
        },
      },
    ]);
    simulation.service.control.start('guild', DRILL);
    await simulation.runUntil(() => startupCompleted(simulation), 120);
    const since = simulation.sent.length;

    await simulation.runUntil(
      () => routine(simulation, since).length >= 13,
      20 * 60,
    );

    expect(routine(simulation, since)).toEqual([
      'повернутись',
      // No trip has ended yet, so nothing to check or sell.
      'р',
      'копати',
      'р',
      'збирати',
      'інв',
      // The mine brought 2 berries and 2 worms; of 4 worms 3 stay as bait.
      'продати коралова ягода 2',
      "продати черв'як 1",
      'р',
      'копати',
      'інв',
      // The meadow brought 3 mushrooms and 1 berry; the player's own stay.
      'продати гриб 3',
      'продати ягоди 1',
    ]);

    const player = simulation.game.player(PLAYER.login);
    expect(player.location).toBe(GameLocation.Mine);
    expect([...player.goods].filter(([, quantity]) => quantity > 0)).toEqual([
      ['Гриб', 10],
      ['Морква', 9],
      ['Ягоди', 4],
      ["Черв'як", 3],
    ]);
    expect(simulation.activeRun(PLAYER.id, DRILL)?.status).toBe(
      RunStatus.Running,
    );
  });

  test('sells a sale Twitch dropped in the next round', async () => {
    simulation = await Simulation.create([
      {
        ...PLAYER,
        game: {
          location: GameLocation.Shore,
          goods: new Map([
            ['Гриб', 10],
            ["Черв'як", 3],
          ]),
        },
      },
    ]);
    simulation.dropNext('продати коралова ягода 2');
    simulation.service.control.start('guild', DRILL);
    await simulation.runUntil(() => startupCompleted(simulation), 120);
    const since = simulation.sent.length;

    await simulation.runUntil(
      () => routine(simulation, since).length >= 12,
      20 * 60,
    );

    expect(simulation.dropped.map((entry) => entry.text)).toEqual([
      'продати коралова ягода 2',
    ]);
    expect(routine(simulation, since)).toEqual([
      'р',
      'копати',
      'р',
      'збирати',
      'інв',
      // The berries never reached the game; the round goes on without them.
      "продати черв'як 2",
      'р',
      'копати',
      'інв',
      // The next round sells them first, then the meadow's haul.
      'продати коралова ягода 2',
      'продати гриб 3',
      'продати ягоди 1',
    ]);
    expect(
      [...simulation.game.player(PLAYER.login).goods].filter(
        ([, quantity]) => quantity > 0,
      ),
    ).toEqual([
      ['Гриб', 10],
      ["Черв'як", 3],
    ]);
  });

  test('stops with an alarm when the player turns up at sea mid-loop', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('guild', DRILL);
    await simulation.runUntil(() => startupCompleted(simulation), 120);
    const since = simulation.sent.length;

    // After the first dig the rod rests longer than the trip, so the drill
    // waits ashore for it.
    await simulation.runUntil(
      () => routine(simulation, since).includes('копати'),
      60,
    );
    simulation.game.player(PLAYER.login).rodReadyAt =
      simulation.clockMs + 8 * 60_000;
    await simulation.runUntil(
      () => routine(simulation, since).length >= 3,
      6 * 60,
    );
    await simulation.runFor(5);
    await simulation.say(PLAYER.login, 'виплисти');
    await simulation.runFor(60);

    const run = simulation
      .runs(PLAYER.id)
      .find((candidate) => candidate.drillId === DRILL);
    expect(run?.status).toBe(RunStatus.Failed);
    expect(run?.reason).toContain('AT SEA');
    expect(routine(simulation, since)).toEqual(['р', 'копати', 'р']);
    expect(simulation.game.player(PLAYER.login).location).toBe(
      GameLocation.Sea,
    );
  });

  test('finds the player ashore when its return from the mine was missed', async () => {
    simulation = await Simulation.create([
      { ...PLAYER, game: { location: GameLocation.Shore } },
    ]);
    simulation.service.control.start('guild', DRILL);
    await simulation.runUntil(() => startupCompleted(simulation), 120);
    await simulation.runUntil(
      () => simulation.game.player(PLAYER.login).location === GameLocation.Mine,
      10 * 60,
    );
    await simulation.runFor(10);
    const returnedAt = simulation.game.player(PLAYER.login).activityEndsAt!;

    // The host slept through the return: the game announced it, nobody heard.
    simulation.game.takeDue(returnedAt);
    simulation.clockMs = returnedAt + 3 * 60_000;
    await simulation.runFor(60);

    expect(simulation.game.player(PLAYER.login).location).not.toBe(
      GameLocation.Sea,
    );
    expect(simulation.activeRun(PLAYER.id, DRILL)?.status).toBe(
      RunStatus.Running,
    );
  });
});
