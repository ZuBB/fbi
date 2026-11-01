import { BLOCKING_KIND, isActiveRun, STARTUP_KIND } from '@/src/content/overlay/drill-controls';
import type {
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';

export type StageDisplay = {
  label: string;
  // ISO time the stage is expected to end, when the bot knows it.
  until: string | null;
  overdue: boolean;
};

const IDLE_STAGE: StageDisplay = { label: 'Idle', until: null, overdue: false };
const RUNNING_STATUS = 'running';
const WAIT_STEP = 'wait';
// Startup holds every other drill back, and a blocking drill owns the player.
const KIND_PRIORITY = [STARTUP_KIND, BLOCKING_KIND, 'nonblocking'];

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function getRunDetail(run: DrillRunView) {
  if (run.status !== RUNNING_STATUS) return run.status;
  return run.step?.reason ?? run.status;
}

// The last step of a run that is not running belongs to its previous phase.
function getRunUntil(run: DrillRunView) {
  if (run.status !== RUNNING_STATUS || run.step?.kind !== WAIT_STEP) return null;
  return run.step.until ?? null;
}

function getKindPriority(snapshot: DrillsSnapshot, run: DrillRunView) {
  const kind = snapshot.drills.find((drill) => drill.id === run.drillId)?.kind;
  const priority = kind ? KIND_PRIORITY.indexOf(kind) : -1;
  return priority === -1 ? KIND_PRIORITY.length : priority;
}

// An occupation is game evidence; otherwise the most important active run speaks.
export function getStage(
  snapshot: DrillsSnapshot,
  player: PlayerDrillsView,
): StageDisplay {
  if (player.occupation) {
    return {
      label: capitalize(player.occupation.kind),
      until: player.occupation.endsAt,
      overdue: player.occupation.overdue,
    };
  }

  const [run] = player.runs
    .filter(isActiveRun)
    .sort((left, right) => getKindPriority(snapshot, left) - getKindPriority(snapshot, right));
  if (!run) return IDLE_STAGE;

  const name = snapshot.drills.find((drill) => drill.id === run.drillId)?.name ?? run.drillId;
  return {
    label: `${name}: ${getRunDetail(run)}`,
    until: getRunUntil(run),
    overdue: false,
  };
}
