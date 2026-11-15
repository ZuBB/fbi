// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import type { PlayerDrillsView } from '@/src/shared/protocol/drills';
import { getPlayerOptionLabel } from '../player-label';

type Profile = PlayerDrillsView['profile'];

const player = (login: string, profile: Profile): PlayerDrillsView => ({
  playerId: `@${login}`,
  login,
  profile,
  startup: { status: 'completed', reason: null },
  location: null,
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
      '[1] gazdazubb ✦1 ★24 Lv.7 (9228XP)',
    ],
    [
      'no prestige yet',
      player('plainvale', { level: 9, prestigeLevel: 0, extendedPrestigeLevel: 0, xp: 44164 }),
      2,
      '[3] plainvale Lv.9 (44164XP)',
    ],
    [
      'prestige without the extended one',
      player('thirdfile', { level: 3, prestigeLevel: 2, extendedPrestigeLevel: 0, xp: 150 }),
      1,
      '[2] thirdfile ★2 Lv.3 (150XP)',
    ],
    [
      'a profile recorded before its XP was read',
      player('dusk_rue', { level: 10, prestigeLevel: 23, extendedPrestigeLevel: 1, xp: null }),
      3,
      '[4] dusk_rue ✦1 ★23 Lv.10',
    ],
    ['no profile yet', player('linenmornings', null), 4, '[5] linenmornings'],
  ] as [string, PlayerDrillsView, number, string][])('shows %s', (
    _case: string,
    option: PlayerDrillsView,
    index: number,
    expected: string,
  ) => {
    expect(getPlayerOptionLabel(option, index)).toBe(expected);
  });
});
