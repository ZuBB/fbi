// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import type {
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';
import { getStage } from '../stage';

const UPDATED_AT = '2026-10-23T12:00:00.000Z';
const UNTIL = '2026-10-23T12:05:00.000Z';

const run = (
  drillId: string,
  status: string,
  step: DrillRunView['step'] = null,
): DrillRunView => ({
  id: `${drillId}-${status}`,
  drillId,
  status,
  phase: 'loop',
  cursor: 0,
  step,
  reason: null,
  startedAt: UPDATED_AT,
  updatedAt: UPDATED_AT,
  endedAt: null,
});

const player = (runs: DrillRunView[], overrides: Partial<PlayerDrillsView> = {}): PlayerDrillsView => ({
  playerId: 'player-1',
  login: 'homka',
  profile: null,
  startup: { status: 'completed', reason: null },
  location: null,
  occupation: null,
  pendingCommand: null,
  paused: false,
  runs,
  ...overrides,
});

const snapshot: DrillsSnapshot = {
  drills: [
    { id: 'initial', name: 'Initial', kind: 'startup', implemented: true },
    { id: 'aggressive-fishing', name: 'Aggressive fishing', kind: 'blocking', implemented: true },
    { id: 'scouting', name: 'Scouting', kind: 'nonblocking', implemented: true },
  ],
  players: [],
};

describe('stage', () => {
  test('shows the occupation and its end first', () => {
    const current = player([run('aggressive-fishing', 'running', { kind: 'wait', reason: 'Rod cooldown', until: UNTIL })], {
      occupation: { kind: 'mining', endsAt: UNTIL, overdue: true },
    });
    expect(getStage(snapshot, current)).toEqual({ label: 'Mining', until: UNTIL, overdue: true });
  });

  test('prefers the blocking drill over a newer nonblocking one', () => {
    const current = player([
      run('scouting', 'running', { kind: 'command', reason: 'Scout', command: 'scout' }),
      run('aggressive-fishing', 'running', { kind: 'wait', reason: 'Rod cooldown', until: UNTIL }),
    ]);
    expect(getStage(snapshot, current)).toEqual({
      label: 'Aggressive fishing: Rod cooldown',
      until: UNTIL,
      overdue: false,
    });
  });

  test('prefers startup over every other drill', () => {
    const current = player([
      run('aggressive-fishing', 'queued'),
      run('initial', 'running', { kind: 'command', reason: 'Read inventory' }),
    ]);
    expect(getStage(snapshot, current)).toEqual({
      label: 'Initial: Read inventory',
      until: null,
      overdue: false,
    });
  });

  test('shows the status of a run that is not running yet', () => {
    const current = player([run('aggressive-fishing', 'stopping', { kind: 'wait', reason: 'Rod cooldown', until: UNTIL })]);
    expect(getStage(snapshot, current)).toEqual({
      label: 'Aggressive fishing: stopping',
      until: null,
      overdue: false,
    });
  });

  test('is idle without active runs', () => {
    expect(getStage(snapshot, player([run('scouting', 'failed')]))).toEqual({
      label: 'Idle',
      until: null,
      overdue: false,
    });
  });
});
