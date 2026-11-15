// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import type {
  DrillDefinitionView,
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';
import {
  describeDrillRequest,
  getActiveDrillId,
  getDrillControlRows,
  getPlayerNote,
  selectDrillRow,
  selectPlayer,
} from '../drill-controls';

const UPDATED_AT = '2026-10-22T12:00:00.000Z';

const DRILLS: DrillDefinitionView[] = [
  { id: 'initial', name: 'Initial', kind: 'startup', implemented: true },
  { id: 'aggressive-fishing', name: 'Aggressive fishing', kind: 'blocking', implemented: true },
  { id: 'scouting', name: 'Scouting', kind: 'nonblocking', implemented: true },
  { id: 'guild-xp-mining', name: 'Guild XP mining', kind: 'blocking', implemented: true },
  { id: 'expeditioning', name: 'Expeditioning', kind: 'nonblocking', implemented: false },
  { id: 'sea-boss', name: 'Sea boss', kind: 'blocking', implemented: false },
];

// Sent out of alphabetical order, with mixed case and two drills sharing a name.
const UNSORTED_DRILLS: DrillDefinitionView[] = [
  { id: 'trolling', name: 'trolling', kind: 'blocking', implemented: true },
  { id: 'night-fishing', name: 'Night fishing', kind: 'blocking', implemented: true },
  { id: 'deep-sea-b', name: 'deep sea', kind: 'blocking', implemented: true },
  { id: 'bait-crafting', name: 'Bait crafting', kind: 'blocking', implemented: true },
  { id: 'deep-sea-a', name: 'Deep sea', kind: 'blocking', implemented: true },
];

const run = (drillId: string, status: string, reason: string | null = null): DrillRunView => ({
  id: `${drillId}-${status}`,
  drillId,
  status,
  phase: 'loop',
  cursor: 0,
  step: null,
  reason,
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

const snapshot = (players: PlayerDrillsView[], drills: DrillDefinitionView[] = DRILLS): DrillsSnapshot => ({
  drills: drills.map((drill) => ({ ...drill })),
  players,
});

describe('drill control rows', () => {
  test('lists only implemented blocking drills, even while a background one runs', () => {
    const current = player([run('scouting', 'running')]);
    const rows = getDrillControlRows(snapshot([current]), current);
    expect(rows.map((row) => row.drillId)).toEqual(['aggressive-fishing', 'guild-xp-mining']);
  });

  test('offers start for drills that never ran or have finished', () => {
    const current = player([run('guild-xp-mining', 'failed', 'No bait')]);
    const rows = getDrillControlRows(snapshot([current]), current);
    expect(rows).toEqual([
      { drillId: 'aggressive-fishing', name: 'Aggressive fishing', status: 'off', reason: null, active: false, action: 'start' },
      { drillId: 'guild-xp-mining', name: 'Guild XP mining', status: 'failed', reason: 'No bait', active: false, action: 'start' },
    ]);
  });

  test('prefers an active run over a newer finished one', () => {
    const current = player([run('guild-xp-mining', 'stopped'), run('guild-xp-mining', 'running')]);
    const [, mining] = getDrillControlRows(snapshot([current]), current);
    expect(mining).toMatchObject({ status: 'running', active: true, action: 'stop' });
  });

  test('offers stop for queued runs and nothing while stopping', () => {
    const current = player([run('aggressive-fishing', 'stopping'), run('guild-xp-mining', 'queued')]);
    const [fishing, mining] = getDrillControlRows(snapshot([current]), current);
    expect(fishing).toMatchObject({ status: 'stopping', active: true, action: null });
    expect(mining).toMatchObject({ status: 'queued', active: true, action: 'stop' });
  });

  test('sorts drills by name, ignoring case, and leaves the backend order alone', () => {
    const current = player([]);
    const unsorted = snapshot([current], UNSORTED_DRILLS);
    const rows = getDrillControlRows(unsorted, current);
    expect(rows.map((row) => row.name)).toEqual([
      'Bait crafting',
      'Deep sea',
      'deep sea',
      'Night fishing',
      'trolling',
    ]);
    expect(unsorted.drills.map((drill) => drill.id)).toEqual(UNSORTED_DRILLS.map((drill) => drill.id));
  });

  test('breaks name ties by drill id, whatever order they arrive in', () => {
    const current = player([]);
    const reversed = snapshot([current], [...UNSORTED_DRILLS].reverse());
    const ids = (drills: DrillsSnapshot) =>
      getDrillControlRows(drills, current)
        .filter((row) => row.name.toLowerCase() === 'deep sea')
        .map((row) => row.drillId);
    expect(ids(snapshot([current], UNSORTED_DRILLS))).toEqual(['deep-sea-a', 'deep-sea-b']);
    expect(ids(reversed)).toEqual(['deep-sea-a', 'deep-sea-b']);
  });
});

describe('selection', () => {
  const first = player([]);
  const second = player([run('guild-xp-mining', 'running')], { playerId: 'player-2', login: 'fisher' });
  const current = snapshot([first, second]);

  test('keeps the remembered player and falls back to the first one', () => {
    expect(selectPlayer(current, 'player-2')).toBe(second);
    expect(selectPlayer(current, 'gone')).toBe(first);
    expect(selectPlayer(current, null)).toBe(first);
    expect(selectPlayer(null, 'player-2')).toBeNull();
  });

  test('keeps the remembered drill, else the first active one, else the first one', () => {
    const rows = getDrillControlRows(current, second);
    expect(selectDrillRow(rows, 'aggressive-fishing')?.drillId).toBe('aggressive-fishing');
    expect(selectDrillRow(rows, 'gone')?.drillId).toBe('guild-xp-mining');
    expect(selectDrillRow(getDrillControlRows(current, first), null)?.drillId).toBe('aggressive-fishing');
    expect(selectDrillRow([], null)).toBeNull();
  });

  test('finds the blocking drill a newly picked player runs', () => {
    expect(getActiveDrillId(current, 'player-2')).toBe('guild-xp-mining');
    expect(getActiveDrillId(current, 'player-1')).toBeNull();
    expect(getActiveDrillId(current, 'gone')).toBeNull();
  });

  test('counts a stopping run as active and ignores background drills', () => {
    const stopping = player([run('scouting', 'running'), run('aggressive-fishing', 'stopping')]);
    const background = player([run('scouting', 'running')]);
    expect(getActiveDrillId(snapshot([stopping]), 'player-1')).toBe('aggressive-fishing');
    expect(getActiveDrillId(snapshot([background]), 'player-1')).toBeNull();
  });

  test('defaults to the first drill by name, but still follows the active one', () => {
    const idle = player([]);
    const busy = player([run('night-fishing', 'running')], { playerId: 'player-2', login: 'fisher' });
    const unsorted = snapshot([idle, busy], UNSORTED_DRILLS);
    expect(selectDrillRow(getDrillControlRows(unsorted, idle), null)?.drillId).toBe('bait-crafting');
    expect(selectDrillRow(getDrillControlRows(unsorted, busy), null)?.drillId).toBe('night-fishing');
    expect(selectDrillRow(getDrillControlRows(unsorted, busy), 'trolling')?.drillId).toBe('trolling');
    expect(getActiveDrillId(unsorted, 'player-2')).toBe('night-fishing');
  });
});

describe('player note', () => {
  test('is empty once startup completed and the bot is running', () => {
    expect(getPlayerNote(player([]))).toBeNull();
  });

  test('shows a pause before the startup state', () => {
    expect(getPlayerNote(player([], { paused: true, startup: { status: 'running', reason: null } }))).toBe('paused');
    expect(getPlayerNote(player([], { startup: { status: 'failed', reason: null } }))).toBe('startup failed');
  });
});

describe('drill request label', () => {
  test('names the drill and the player', () => {
    expect(describeDrillRequest(snapshot([player([])]), 'start', 'player-1', 'scouting')).toBe(
      'Start Scouting for homka',
    );
  });

  test('falls back to ids without a snapshot', () => {
    expect(describeDrillRequest(null, 'stop', 'player-2', 'scouting')).toBe('Stop scouting for player-2');
  });
});
