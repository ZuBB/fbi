import { expect, test } from 'bun:test';

import type { ControlEvent } from '../../../shared/protocol/control.js';
import type { PlayerControl } from '../../dispatcher/player-control.js';
import { handleDrillsCommand } from '../drills-control.js';

const snapshot = { drills: [], players: [] };

const createControl = (calls: string[]): PlayerControl =>
  ({
    snapshot: () => snapshot,
    start: (requestId: string, drillId: string) => {
      calls.push(`start ${requestId} ${drillId}`);
      return { ok: true, runId: 'run-1' };
    },
    stop: (requestId: string, drillId: string) => {
      calls.push(`stop ${requestId} ${drillId}`);
      return { ok: false, error: 'No active run' };
    },
    manualCommand: (text: string, playerId?: string) => {
      calls.push(`manual ${text} ${playerId}`);
      return { ok: true };
    },
  }) as unknown as PlayerControl;

test('routes drill controls and manual commands through the player control', () => {
  const calls: string[] = [];
  const sent: ControlEvent[] = [];
  const broadcasts: ControlEvent[] = [];
  const control = createControl(calls);
  const socket = { send: (event: ControlEvent): void => void sent.push(event) };
  const broadcast = (event: ControlEvent): void => void broadcasts.push(event);

  expect(
    handleDrillsCommand(
      control,
      socket,
      { type: 'drills.start', requestId: 'r1', drillId: 'scouting' },
      broadcast,
    ),
  ).toBe(true);
  expect(
    handleDrillsCommand(
      control,
      socket,
      { type: 'drills.stop', requestId: 'r2', drillId: 'scouting' },
      broadcast,
    ),
  ).toBe(true);
  expect(
    handleDrillsCommand(
      control,
      socket,
      {
        type: 'chat.command',
        command: 'інв',
        requestId: 'r3',
        playerId: 'player-2',
      },
      broadcast,
    ),
  ).toBe(true);
  expect(
    handleDrillsCommand(control, socket, { type: 'bot.pause' }, broadcast),
  ).toBe(false);

  expect(calls).toEqual([
    'start r1 scouting',
    'stop r2 scouting',
    'manual інв player-2',
  ]);
  expect(sent).toEqual([
    { type: 'drills.result', requestId: 'r1', ok: true, runId: 'run-1' },
    {
      type: 'drills.result',
      requestId: 'r2',
      ok: false,
      error: 'No active run',
    },
    { type: 'drills.result', requestId: 'r3', ok: true },
    { type: 'bot.log', level: 'info', message: 'Queued manual command: інв' },
  ]);
  expect(broadcasts).toEqual([
    { type: 'drills.snapshot', snapshot },
    { type: 'drills.snapshot', snapshot },
  ]);
});
