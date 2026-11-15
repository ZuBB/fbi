// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import type { PlayerDrillsView } from '@/src/shared/protocol/drills';
import { getPlayerOptionLabel } from '../player-label';

type Profile = PlayerDrillsView['profile'];
type Location = PlayerDrillsView['location'];

const LEVEL_SEVEN: Profile = { level: 7, prestigeLevel: 0, extendedPrestigeLevel: 0, xp: 12 };

const player = (
  login: string,
  profile: Profile,
  location: Location = 'shore',
): PlayerDrillsView => ({
  playerId: `@${login}`,
  login,
  profile,
  startup: { status: 'completed', reason: null },
  location,
  occupation: null,
  pendingCommand: null,
  paused: false,
  runs: [],
});

describe('player option label', () => {
  test.each([
    [
      'both prestige marks',
      player('gazdazubb', { level: 7, prestigeLevel: 24, extendedPrestigeLevel: 1, xp: 9228 }),
      0,
      '[1] gazdazubb ✦1 ★24 Lv.7 (9228XP) <shore>',
    ],
    [
      'no prestige yet',
      player('plainvale', { level: 9, prestigeLevel: 0, extendedPrestigeLevel: 0, xp: 44164 }),
      2,
      '[3] plainvale Lv.9 (44164XP) <shore>',
    ],
    [
      'prestige without the extended one',
      player('thirdfile', { level: 3, prestigeLevel: 2, extendedPrestigeLevel: 0, xp: 150 }),
      1,
      '[2] thirdfile ★2 Lv.3 (150XP) <shore>',
    ],
    [
      'a profile recorded before its XP was read',
      player('dusk_rue', { level: 10, prestigeLevel: 23, extendedPrestigeLevel: 1, xp: null }),
      3,
      '[4] dusk_rue ✦1 ★23 Lv.10 <shore>',
    ],
    ['no profile yet', player('linenmornings', null), 4, '[5] linenmornings <shore>'],
    [
      'a player out at sea',
      player('gazdazubb', LEVEL_SEVEN, 'sea'),
      0,
      '[1] gazdazubb Lv.7 (12XP) <sea>',
    ],
    [
      'a player in the mine',
      player('gazdazubb', LEVEL_SEVEN, 'mine'),
      0,
      '[1] gazdazubb Lv.7 (12XP) <mine>',
    ],
    [
      'a player on the meadow',
      player('gazdazubb', LEVEL_SEVEN, 'meadow'),
      0,
      '[1] gazdazubb Lv.7 (12XP) <meadow>',
    ],
    [
      'a location not seen yet',
      player('gazdazubb', LEVEL_SEVEN, null),
      0,
      '[1] gazdazubb Lv.7 (12XP) <unknown>',
    ],
    [
      'neither a profile nor a location yet',
      player('linenmornings', null, null),
      4,
      '[5] linenmornings <unknown>',
    ],
  ] as [string, PlayerDrillsView, number, string][])('shows %s', (
    _case: string,
    option: PlayerDrillsView,
    index: number,
    expected: string,
  ) => {
    expect(getPlayerOptionLabel(option, index)).toBe(expected);
  });
});
