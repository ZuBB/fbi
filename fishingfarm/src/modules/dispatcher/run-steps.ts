import { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import type { CommandResult } from '../command-slot/command-result.js';
import { ResultReason } from '../command-slot/command-result.js';
import {
  command,
  DrillPhase,
  fail,
  isFailure,
  StepKind,
  wait,
  type DrillContext,
  type Step,
} from '../drills/drill.js';
import type { AnyDrill } from '../drills/registry.js';
import type { PlayerWorld } from '../world/world.types.js';
import type { Run, StepSnapshot } from './run.types.js';

// After a command came back without an answer, wait before asking again.
const RETRY_BACKOFF_MS = 15_000;

const UNANSWERED = new Set([
  ResultReason.NotSent,
  ResultReason.Timeout,
  ResultReason.Uncertain,
  ResultReason.Ambiguous,
]);

// Results that say the command may never have reached the game.
const UNDELIVERED = new Set([ResultReason.NotSent, ResultReason.Uncertain]);

// A best-effort command that was lost is not the drill's concern.
const isIgnoredLoss = (result: CommandResult): boolean =>
  !result.ok &&
  UNDELIVERED.has(result.reason) &&
  result.request.delivery === DeliveryMode.BestEffort;

const contextOf = (
  run: Run,
  world: PlayerWorld,
  now: Date,
): DrillContext<unknown> => ({
  world,
  memory: run.memory,
  run: {
    id: run.id,
    startedAt: run.startedAt ?? run.createdAt,
    phase: run.phase,
  },
  now,
});

// A drill that throws holds nothing, and its loop reports the error on the
// next ask.
const holds = (
  check: ((context: DrillContext<unknown>) => boolean) | undefined,
  run: Run,
  world: PlayerWorld,
  now: Date,
): boolean => {
  try {
    return check?.(contextOf(run, world, now)) ?? false;
  } catch {
    return false;
  }
};

// HACK(sea-boss): see Drill.claimsAvatar.
export const claimsAvatar = (
  run: Run,
  drill: AnyDrill,
  world: PlayerWorld,
  now: Date,
): boolean => holds(drill.claimsAvatar, run, world, now);

// HACK(sea-boss): see Drill.outranksClaims.
export const outranksClaims = (
  run: Run,
  drill: AnyDrill,
  world: PlayerWorld,
  now: Date,
): boolean => holds(drill.outranksClaims, run, world, now);

export const snapshotOf = (step: Step): StepSnapshot => {
  switch (step.kind) {
    case StepKind.Command:
      return {
        kind: step.kind,
        reason: step.reason,
        command: step.request.command,
      };
    case StepKind.Wait:
      return {
        kind: step.kind,
        reason: step.reason,
        until: step.until?.toISOString(),
      };
    case StepKind.Fail:
      return { kind: step.kind, reason: step.reason };
    default:
      return { kind: step.kind };
  }
};

// The dispatcher runs pre-loop and stop lists itself; the drill only owns its loop.
export const nextStep = (
  run: Run,
  drill: AnyDrill,
  world: PlayerWorld,
  now: Date,
): Step => {
  if (run.retryAt && run.retryAt > now) {
    return wait('Retrying after an unanswered command', run.retryAt);
  }

  if (run.phase === DrillPhase.PreLoop && drill.preLoop?.[run.cursor]) {
    return command(
      drill.preLoop[run.cursor],
      `Pre-loop step ${run.cursor + 1}`,
    );
  }

  if (run.phase === DrillPhase.Stop && drill.stop?.[run.cursor]) {
    return command(drill.stop[run.cursor], `Stop step ${run.cursor + 1}`);
  }

  try {
    return drill.loop(contextOf(run, world, now));
  } catch (error) {
    return fail(`Drill error: ${String(error)}`);
  }
};

export enum DeliveryKind {
  Progress = 'progress',
  Failed = 'failed',
}

export type Delivery =
  | { kind: DeliveryKind.Progress; run: Run }
  | { kind: DeliveryKind.Failed; run: Run; reason: string };

// Applies a settled result to the run that issued it, once.
export const applyResult = (
  run: Run,
  drill: AnyDrill,
  result: CommandResult,
  issuedIn: DrillPhase,
  world: PlayerWorld,
  now: Date,
): Delivery => {
  const retryAt =
    !result.ok && UNANSWERED.has(result.reason)
      ? new Date(now.getTime() + RETRY_BACKOFF_MS)
      : null;

  if (issuedIn !== run.phase) {
    return { kind: DeliveryKind.Progress, run };
  }

  if (run.phase === DrillPhase.Stop) {
    return {
      kind: DeliveryKind.Progress,
      run: { ...run, cursor: run.cursor + 1 },
    };
  }

  if (run.phase === DrillPhase.PreLoop) {
    const cursor = result.ok ? run.cursor + 1 : run.cursor;
    return { kind: DeliveryKind.Progress, run: { ...run, cursor, retryAt } };
  }

  if (isIgnoredLoss(result)) {
    return { kind: DeliveryKind.Progress, run: { ...run, retryAt } };
  }

  const memory = drill.onResult
    ? drill.onResult(run.memory, result, world)
    : run.memory;

  if (isFailure(memory)) {
    return { kind: DeliveryKind.Failed, run, reason: memory.reason };
  }

  return { kind: DeliveryKind.Progress, run: { ...run, memory, retryAt } };
};
