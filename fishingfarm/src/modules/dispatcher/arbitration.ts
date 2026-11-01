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
// HACK(sea-boss): a background run that claims the avatar goes first of all,
// and active blocking runs are not asked until it lets go; see
// Drill.claimsAvatar.
export const arbitrationOrder = (
  runs: Run[],
  claimant: Run | null = null,
): Run[] => {
  const startup = runs.filter(isStartupRun);

  if (startup.length > 0) {
    return startup;
  }

  if (claimant) {
    return [
      ...runs.filter(isStoppingBlockingRun),
      claimant,
      ...runs.filter(
        (run): boolean => isNonblockingRun(run) && run.id !== claimant.id,
      ),
    ];
  }

  return [
    ...runs.filter(isStoppingBlockingRun),
    ...runs.filter(isNonblockingRun),
    ...runs.filter(isActiveBlockingRun),
  ];
};

// Blocking runs a claimant keeps waiting, so the panel can say why.
export const pausedByClaimant = (runs: Run[], claimant: Run | null): Run[] =>
  claimant ? runs.filter(isActiveBlockingRun) : [];
