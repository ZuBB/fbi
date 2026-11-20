// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import type {
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';
import {
  buildExpeditioningOptions,
  getExpeditioningView,
} from '../expeditioning';

const UPDATED_AT = '2026-11-20T12:00:00.000Z';
const UNTIL = '2026-11-20T14:30:00.000Z';

const run = (status: string, overrides: Partial<DrillRunView> = {}): DrillRunView => ({
  id: `run-${status}`,
  drillId: 'expeditioning',
  status,
  phase: 'loop',
  cursor: 0,
  step: null,
  reason: null,
  startedAt: UPDATED_AT,
  updatedAt: UPDATED_AT,
  endedAt: null,
  ...overrides,
});

const player = (runs: DrillRunView[]): PlayerDrillsView => ({
  playerId: '@linenmornings',
  login: 'linenmornings',
  profile: null,
  startup: { status: 'completed', reason: null },
  location: 'shore',
  occupation: null,
  pendingCommand: null,
  paused: false,
  runs,
});

const snapshot = (implemented = true): DrillsSnapshot => ({
  drills: [
    { id: 'expeditioning', name: 'Expeditioning', kind: 'nonblocking', implemented },
  ],
  players: [],
});

describe('expeditioning view', () => {
  test('is missing while the bot has no such drill', () => {
    expect(getExpeditioningView(snapshot(false), player([]))).toBeNull();
  });

  test('offers a start when nothing runs', () => {
    expect(getExpeditioningView(snapshot(), player([]))).toEqual({
      status: 'off',
      detail: null,
      until: null,
      active: false,
      action: 'start',
    });
  });

  test('shows what a running run waits for, and offers a stop', () => {
    const out = run('running', {
      step: { kind: 'wait', reason: 'Джунглі is out (1 of 3 collected)', until: UNTIL },
    });

    expect(getExpeditioningView(snapshot(), player([run('failed'), out]))).toEqual({
      status: 'running',
      detail: 'Джунглі is out (1 of 3 collected)',
      until: UNTIL,
      active: true,
      action: 'stop',
    });
  });

  test('shows why the latest run failed', () => {
    const failed = run('failed', {
      reason: 'Expeditions open at level 10; the player is level 9',
      step: { kind: 'wait', reason: 'stale', until: UNTIL },
    });

    expect(getExpeditioningView(snapshot(), player([failed]))).toMatchObject({
      status: 'failed',
      detail: 'Expeditions open at level 10; the player is level 9',
      until: null,
      action: 'start',
    });
  });
});

describe('expeditioning options', () => {
  test('sends null for Auto and a count only with the count goal', () => {
    expect(buildExpeditioningOptions('auto', 'next-level', 3)).toEqual({
      expedition: null,
      until: { kind: 'next-level' },
    });
    expect(buildExpeditioningOptions('ruins', 'count', 4.7)).toEqual({
      expedition: 'ruins',
      until: { kind: 'count', count: 4 },
    });
    expect(buildExpeditioningOptions('caves', 'stopped', 3)).toEqual({
      expedition: 'caves',
      until: { kind: 'stopped' },
    });
  });
});
