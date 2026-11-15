import { describe, expect, test } from 'bun:test';

import { DrillKind, DrillPhase } from '../../drills/drill.js';
import { arbitrationOrder, firstClaimant } from '../arbitration.js';
import { RunStatus, type Run } from '../run.types.js';

const NOW = new Date('2026-10-19T10:30:00.000Z');

const run = (drillId: string, kind = DrillKind.Nonblocking): Run => ({
  id: drillId,
  playerId: '@gazdazubb',
  drillId,
  kind,
  status: RunStatus.Running,
  phase: DrillPhase.Loop,
  cursor: 0,
  memory: {},
  lastStep: null,
  reason: null,
  retryAt: null,
  bootId: null,
  createdAt: NOW,
  startedAt: NOW,
  updatedAt: NOW,
  endedAt: null,
});

const ids = (runs: Run[]): string[] => runs.map((each) => each.drillId);

describe('firstClaimant', () => {
  test('is nobody when nothing claims', () => {
    expect(firstClaimant([])).toBeNull();
  });

  test('puts the sea boss before shore work', () => {
    expect(
      firstClaimant([run('banking'), run('boat-bump'), run('sea-boss')])
        ?.drillId,
    ).toBe('sea-boss');
  });

  test('puts spending before the bank', () => {
    const claiming = [
      run('banking'),
      run('equipment-bump'),
      run('expeditioning'),
      run('boat-bump'),
    ];

    expect(firstClaimant(claiming)?.drillId).toBe('boat-bump');
    expect(firstClaimant(claiming.slice(0, 3))?.drillId).toBe('expeditioning');
    expect(firstClaimant(claiming.slice(0, 2))?.drillId).toBe('equipment-bump');
  });

  test('puts a drill that is not listed last, in run order', () => {
    expect(firstClaimant([run('scouting'), run('banking')])?.drillId).toBe(
      'banking',
    );
    expect(firstClaimant([run('scouting'), run('dailies')])?.drillId).toBe(
      'scouting',
    );
  });
});

describe('arbitrationOrder', () => {
  const fishing = run('aggressive-fishing', DrillKind.Blocking);
  const scouting = run('scouting');
  const banking = run('banking');

  test('asks background runs before the blocking one', () => {
    expect(ids(arbitrationOrder([fishing, scouting, banking]))).toEqual([
      'scouting',
      'banking',
      'aggressive-fishing',
    ]);
  });

  test('asks the claimant first and leaves the blocking run out', () => {
    expect(
      ids(arbitrationOrder([fishing, scouting, banking], banking)),
    ).toEqual(['banking', 'scouting']);
  });
});
