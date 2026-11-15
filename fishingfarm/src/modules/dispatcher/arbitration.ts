import { DrillKind } from '../drills/drill.js';
import { RunStatus, type Run } from './run.types.js';

// Which claim wins when several background drills want the player at once.
// The sea boss cannot wait; then shore work, spending before the bank, so the
// bank deposits what is left. A drill that is not listed comes last.
const CLAIM_PRIORITY = [
  'sea-boss',
  'boat-bump',
  'expeditioning',
  'equipment-bump',
  'banking',
];

const claimRank = (run: Run): number => {
  const rank = CLAIM_PRIORITY.indexOf(run.drillId);

  return rank === -1 ? CLAIM_PRIORITY.length : rank;
};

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
// A background run that claims the avatar goes first of all, and active
// blocking runs are not asked until it lets go; see Drill.claimsAvatar.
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

// The claim that wins; runs of equal rank keep their order.
export const firstClaimant = (claiming: Run[]): Run | null =>
  claiming.reduce<Run | null>(
    (best, run): Run =>
      best && claimRank(best) <= claimRank(run) ? best : run,
    null,
  );
