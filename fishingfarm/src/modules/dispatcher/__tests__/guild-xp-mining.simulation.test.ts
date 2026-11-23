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
// Several five-minute trips on a one-second tick take about 3 s locally and
// over 5 s, bun's default, on the CI runner.
const TEST_TIMEOUT_MS = 60_000;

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

  test(
    'sells one group per trip back, keeping three worms',
    async () => {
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
        () => routine(simulation, since).length >= 23,
        40 * 60,
      );

      // A mine trip brings 2 berries and 2 worms, a meadow trip 3 mushrooms
      // and 1 berry; the player's own goods stay.
      expect(routine(simulation, since)).toEqual([
        'повернутись',
        // No trip has ended yet, so nothing to check or sell.
        'р',
        'копати',
        'р',
        'збирати',
        // After the 1st trip: extended prestige goods.
        'інв',
        'продати коралова ягода 2',
        'р',
        'копати',
        // After the 2nd: meadow goods.
        'інв',
        'продати гриб 3',
        'продати ягоди 1',
        'р',
        'збирати',
        // After the 3rd: mine goods. Of 6 worms 3 stay as bait.
        'інв',
        "продати черв'як 3",
        'р',
        'копати',
        // After the 4th: seeds, and no trip brought any.
        'р',
        'збирати',
        // After the 5th: extended prestige goods of the 3rd and the 5th trip.
        'інв',
        'продати коралова ягода 4',
        'р',
      ]);

      // The meadow goods of the 4th and the 6th trip and the worms of the 5th
      // wait for their turns.
      const player = simulation.game.player(PLAYER.login);
      expect([...player.goods].filter(([, quantity]) => quantity > 0)).toEqual([
        ['Гриб', 16],
        ['Морква', 9],
        ['Ягоди', 6],
        ["Черв'як", 5],
      ]);
      expect(simulation.activeRun(PLAYER.id, DRILL)?.status).toBe(
        RunStatus.Running,
      );
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'sends a sale 30 seconds after the message before it',
    async () => {
      simulation = await Simulation.create([
        { ...PLAYER, game: { location: GameLocation.Shore } },
      ]);
      simulation.service.control.start('guild', DRILL);
      await simulation.runUntil(() => startupCompleted(simulation), 120);
      const since = simulation.sent.length;

      await simulation.runUntil(
        () => routine(simulation, since).includes('продати ягоди 1'),
        20 * 60,
      );

      // The round after the meadow trip.
      const round = simulation.sent
        .slice(since)
        .filter((entry) => /^(інв|продати .+)$/u.test(entry.text))
        .slice(-3);
      expect(round.map((entry) => entry.text)).toEqual([
        'інв',
        'продати гриб 3',
        'продати ягоди 1',
      ]);
      const [checked, first, second] = round.map((entry) => entry.at);
      expect(first - checked).toBeGreaterThanOrEqual(30_000);
      expect(second - first).toBeGreaterThanOrEqual(30_000);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    "sells a sale Twitch dropped at its group's next turn",
    async () => {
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
        () => routine(simulation, since).length >= 20,
        40 * 60,
      );

      expect(simulation.dropped.map((entry) => entry.text)).toEqual([
        'продати коралова ягода 2',
      ]);
      expect(routine(simulation, since)).toEqual([
        'р',
        'копати',
        'р',
        'збирати',
        // The berries never reached the game; they wait for their next turn.
        'інв',
        'р',
        'копати',
        'інв',
        'продати гриб 3',
        'продати ягоди 1',
        'р',
        'збирати',
        'інв',
        "продати черв'як 4",
        'р',
        'копати',
        'р',
        'збирати',
        // The extended prestige goods' turn again: the berries of three trips.
        'інв',
        'продати коралова ягода 6',
      ]);
      // The meadow goods of the 4th trip and the worms of the 5th wait for
      // their turns.
      expect(
        [...simulation.game.player(PLAYER.login).goods].filter(
          ([, quantity]) => quantity > 0,
        ),
      ).toEqual([
        ['Гриб', 13],
        ["Черв'як", 5],
        ['Ягоди', 1],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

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
