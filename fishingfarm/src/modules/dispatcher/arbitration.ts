import { DrillKind } from '../drills/drill.js';
import { RunStatus, type Run } from './run.types.js';

const isStartupRun = (run: Run): boolean => run.kind === DrillKind.Startup;

const isStoppingBlockingRun = (run: Run): boolean =>
  run.kind === DrillKind.Blocking && run.status === RunStatus.Stopping;

const isNonblockingRun = (run: Run): boolean =>
  run.kind === DrillKind.Nonblocking && run.status === RunStatus.Running;

const isActiveBlockingRun = (run: Run): boolean =>
  run.kind === DrillKind.Blocking &&
  (run.status === RunStatus.Starting || run.status === RunStatus.Running);

// The only place that decides which drill may use the command slot first.
// Background drills go first: their windows are short (a scouted spot lives
// three minutes, weather is due at HH:00:20) and they wait most of the time.
export const arbitrationOrder = (runs: Run[]): Run[] => {
  const startup = runs.filter(isStartupRun);

  if (startup.length > 0) {
    return startup;
  }

  return [
    ...runs.filter(isStoppingBlockingRun),
    ...runs.filter(isNonblockingRun),
    ...runs.filter(isActiveBlockingRun),
  ];
};
