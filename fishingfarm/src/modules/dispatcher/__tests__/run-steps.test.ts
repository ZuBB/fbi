import { describe, expect, test } from 'bun:test';

import { DeliveryMode } from '../../../shared/protocol/commands/delivery-mode.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import { DrillKind, DrillPhase } from '../../drills/drill.js';
import type { AnyDrill } from '../../drills/registry.js';
import type { PlayerWorld } from '../../world/world.types.js';
import { applyResult, DeliveryKind } from '../run-steps.js';
import { RunStatus, type Run } from '../run.types.js';

const NOW = new Date('2026-10-30T00:03:30.000Z');
// applyResult only hands the world on to the drill.
const WORLD = {} as PlayerWorld;

const RUN: Run = {
  id: 'run',
  playerId: '@gazdazubb',
  drillId: 'probe',
  kind: DrillKind.Nonblocking,
  status: RunStatus.Running,
  phase: DrillPhase.Loop,
  cursor: 0,
  memory: { asked: 0 },
  lastStep: null,
  reason: null,
  retryAt: null,
  bootId: null,
  createdAt: NOW,
  startedAt: NOW,
  updatedAt: NOW,
  endedAt: null,
};

const lost = (reason: ResultReason, delivery: DeliveryMode): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command: ProfileCommands.PROFILE,
  request: { command: ProfileCommands.PROFILE, delivery },
  reason,
  outcome: null,
});

// A drill that fails on every result it is shown.
const strict = (): { drill: AnyDrill; seen: CommandResult[] } => {
  const seen: CommandResult[] = [];
  const drill = {
    id: 'probe',
    name: 'Probe',
    kind: DrillKind.Nonblocking,
    implemented: true,
    initialMemory: {},
    loop: () => {
      throw new Error('not asked');
    },
    onResult: (_memory: unknown, result: CommandResult) => {
      seen.push(result);
      return { failed: true as const, reason: 'shown' };
    },
  } as AnyDrill;
  return { drill, seen };
};

describe('applyResult', () => {
  test.each([ResultReason.NotSent, ResultReason.Uncertain])(
    'keeps a lost best-effort command (%s) from the drill but still backs off',
    (reason) => {
      const { drill, seen } = strict();

      const delivery = applyResult(
        RUN,
        drill,
        lost(reason, DeliveryMode.BestEffort),
        DrillPhase.Loop,
        WORLD,
        NOW,
      );

      expect(seen).toEqual([]);
      expect(delivery).toMatchObject({
        kind: DeliveryKind.Progress,
        run: { memory: RUN.memory, retryAt: new Date(NOW.getTime() + 15_000) },
      });
    },
  );

  test.each([
    [ResultReason.Timeout, DeliveryMode.BestEffort],
    [ResultReason.Refused, DeliveryMode.BestEffort],
    [ResultReason.Uncertain, DeliveryMode.Report],
    [ResultReason.Uncertain, DeliveryMode.Ensure],
  ])('shows %s in %s mode to the drill', (reason, mode) => {
    const { drill, seen } = strict();

    const delivery = applyResult(
      RUN,
      drill,
      lost(reason, mode),
      DrillPhase.Loop,
      WORLD,
      NOW,
    );

    expect(seen).toHaveLength(1);
    expect(delivery.kind).toBe(DeliveryKind.Failed);
  });
});
