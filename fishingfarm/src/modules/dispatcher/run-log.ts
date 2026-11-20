import type { Logger } from '../../shared/services/logger.js';
import type { CommandResult } from '../command-slot/command-result.js';
import type { Run, StepSnapshot } from './run.types.js';

// Drills cannot log; their step reasons are what explains them. So each new
// decision of a run is logged, though not each new deadline for the same
// one, and so is every result a run is handed.
export const logStep = (
  logger: Logger,
  run: Run,
  snapshot: StepSnapshot,
): void => {
  const previous = run.lastStep;

  if (
    snapshot.kind === previous?.kind &&
    snapshot.reason === previous.reason &&
    snapshot.command === previous.command
  ) {
    return;
  }

  logger.info(`Drill ${run.drillId} ${snapshot.kind}`, {
    reason: snapshot.reason,
    playerId: run.playerId,
    runId: run.id,
    command: snapshot.command,
    until: snapshot.until,
  });
};

export const logResult = (
  logger: Logger,
  run: Run,
  result: CommandResult,
): void => {
  logger.info(`Drill ${run.drillId} result of ${result.command}`, {
    playerId: run.playerId,
    runId: run.id,
    args: result.request.args,
    ok: result.ok,
    outcome: result.outcome,
    reason: result.ok ? null : result.reason,
    detail: result.ok ? null : result.detail,
  });
};
