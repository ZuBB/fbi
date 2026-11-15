import { describe, expect, test } from 'bun:test';

import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import { commands } from '../../../shared/protocol/commands/commands.js';
import {
  ResourcesCommands,
  TRIP_EXAMPLES,
} from '../../../shared/protocol/commands/resources.js';
import { parseActivityMs } from '../../../shared/utils/game-durations.js';
import { FakeGame, GameLocation } from './support/fake-game.js';

const LOGIN = 'gazdazubb';
const TRIPS = [
  [ResourcesCommands.Dig, GameLocation.Mine],
  [ResourcesCommands.Gather, GameLocation.Meadow],
] as const;
// Every documented trip length, for the mine and the meadow alike.
const CASES = TRIPS.flatMap(([command, location]) =>
  TRIP_EXAMPLES.map((example): [string, number, GameLocation] => [
    [commands[command].text, ...example.args].join(' '),
    example.minutes,
    location,
  ]),
);

describe('the fake game', () => {
  test('dig and gather share the trip examples', () => {
    expect(commands[ResourcesCommands.Dig].examples).toBe(TRIP_EXAMPLES);
    expect(commands[ResourcesCommands.Gather].examples).toBe(TRIP_EXAMPLES);
  });

  test.each(CASES)(
    "'%s' sends the player away for %d minutes",
    (text, minutes, location) => {
      const game = new FakeGame();
      game.addPlayer(LOGIN);

      game.receive(LOGIN, text, 0);
      const replies = game
        .takeDue(MILLISECONDS_PER_MINUTE)
        .map((event) => parseActivityMs(event.text));

      expect(game.player(LOGIN).location).toBe(location);
      expect(replies).toEqual([minutes * MILLISECONDS_PER_MINUTE]);
    },
  );
});
