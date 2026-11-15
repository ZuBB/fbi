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
const DRILL = 'active-mining';
const DIG = 'копати 120';
const ROUTINE = /^(повернутись|р|копати 120|інв|продати .+)$/u;
const MINUTE_MS = 60_000;
// A trip is two hours, and the tests run on a one-second tick.
const TEST_TIMEOUT_MS = 120_000;
// Every five minutes in the mine puts this into the inventory.
const LOOT: [string, number][] = [
  ['Коралова ягода', 1],
  ['Кремінь', 1],
  ['Насіння помідора', 1],
];
const GOODS: [string, number][] = [
  ['Морква', 9],
  ['Кремінь', 2],
  ['Коралова ягода', 1],
];

const startupCompleted = (simulation: Simulation): boolean =>
  simulation.startupState(PLAYER.id) === StartupState.Completed;

// What the drill sent after startup; background drills scout meanwhile.
const routine = (
  simulation: Simulation,
  since: number,
): { at: number; text: string }[] =>
  simulation.sent
    .slice(since)
    .filter((entry) => ROUTINE.test(entry.text))
    .map(({ at, text }) => ({ at, text }));

const texts = (simulation: Simulation, since: number): string[] =>
  routine(simulation, since).map((entry) => entry.text);

const owned = (simulation: Simulation): [string, number][] =>
  [...simulation.game.player(PLAYER.login).goods].filter(
    ([, quantity]) => quantity > 0,
  );

describe('active mining in the simulated game', () => {
  let simulation: Simulation;

  afterEach(() => simulation.close());

  test(
    'sells each group on its own clock, closes the trip, and digs again',
    async () => {
      simulation = await Simulation.create([
        {
          ...PLAYER,
          game: {
            location: GameLocation.Shore,
            goods: new Map(GOODS),
            mineLoot: LOOT,
            extendedPrestige: 1,
          },
        },
      ]);
      simulation.service.control.start('active', DRILL);
      await simulation.runUntil(() => startupCompleted(simulation), 120);
      const since = simulation.sent.length;
      const digs = (): number =>
        texts(simulation, since).filter((text) => text === DIG).length;

      await simulation.runUntil(() => digs() >= 2, 3 * 60 * 60);

      const sent = routine(simulation, since);
      const [firstDig, secondDig] = sent.filter((entry) => entry.text === DIG);
      const counts = sent
        .filter((entry) => entry.at < secondDig.at && entry.text === 'інв')
        .map((entry) => Math.round((entry.at - firstDig.at) / MINUTE_MS));

      // The note, then extended every 11 min, regular every 16 and seeds
      // every 31, then three closing rounds once the player is back.
      expect(counts).toEqual([
        0, 11, 16, 22, 31, 32, 33, 44, 48, 55, 62, 64, 66, 77, 80, 88, 93, 96,
        99, 110, 112, 120, 120, 120,
      ]);
      expect(texts(simulation, since).slice(0, 12)).toEqual([
        DIG,
        'інв',
        'інв',
        'продати коралова ягода 2',
        'інв',
        'продати кремінь 3',
        'інв',
        'продати коралова ягода 2',
        'інв',
        'продати насіння помідора 6',
        'інв',
        'продати кремінь 3',
      ]);
      // Back ashore: one cast, then regular, seeds and extended, and the
      // shovel's rest.
      expect(
        sent
          .filter((entry) => entry.at >= firstDig.at + 115 * MINUTE_MS)
          .map((entry) => entry.text),
      ).toEqual([
        'р',
        'інв',
        'продати кремінь 2',
        'інв',
        'продати насіння помідора 6',
        'інв',
        'продати коралова ягода 2',
        DIG,
      ]);
      expect(Math.round((secondDig.at - firstDig.at) / MINUTE_MS)).toBe(125);
      // Everything the trip minted is sold; the goods the player had stay.
      expect(owned(simulation)).toEqual(GOODS);
      expect(simulation.activeRun(PLAYER.id, DRILL)?.status).toBe(
        RunStatus.Running,
      );
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'returns ashore first, and has no extended goods to sell for a player without them',
    async () => {
      simulation = await Simulation.create([
        {
          ...PLAYER,
          game: {
            location: GameLocation.Sea,
            goods: new Map(GOODS),
            mineLoot: [
              ['Кремінь', 1],
              ['Насіння моркви', 2],
            ],
          },
        },
      ]);
      simulation.service.control.start('active', DRILL);
      await simulation.runUntil(() => startupCompleted(simulation), 120);
      const since = simulation.sent.length;

      await simulation.runUntil(
        () => texts(simulation, since).includes('продати насіння моркви 12'),
        40 * 60,
      );

      expect(texts(simulation, since)).toEqual([
        'повернутись',
        DIG,
        'інв',
        // Nothing extended grew by minute 11.
        'інв',
        'інв',
        'продати кремінь 3',
        'інв',
        'інв',
        'продати насіння моркви 12',
      ]);
      expect(simulation.game.player(PLAYER.login).location).toBe(
        GameLocation.Mine,
      );
    },
    TEST_TIMEOUT_MS,
  );
});
