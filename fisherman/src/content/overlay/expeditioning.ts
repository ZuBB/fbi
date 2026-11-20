import {
  getAction,
  isActiveRun,
  type DrillAction,
} from '@/src/content/overlay/drill-controls';
import type {
  DrillRunView,
  DrillsSnapshot,
  ExpeditioningOptions,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';

export type ExpeditioningGoal = ExpeditioningOptions['until']['kind'];

export type Choice<Value extends string> = { value: Value; label: string };

export type ExpeditioningView = {
  status: string;
  // What the run waits for or does, why it failed, or nothing.
  detail: string | null;
  // ISO time the run waits until, while it runs.
  until: string | null;
  active: boolean;
  // Null while a run is finishing its stop sequence.
  action: DrillAction | null;
};

export const EXPEDITIONING_DRILL_ID = 'expeditioning';
// The expedition choice that lets the drill pick.
export const AUTO_EXPEDITION = 'auto';

export const EXPEDITION_CHOICES: Choice<string>[] = [
  { value: AUTO_EXPEDITION, label: 'Auto' },
  { value: 'jungle', label: '🌴 Джунглі' },
  { value: 'caves', label: '🦇 Печери' },
  { value: 'ruins', label: '🏛️ Руїни' },
  { value: 'volcano', label: '🌋 Вулкан' },
  { value: 'abyss', label: '🕳️ Безодня' },
];

export const GOAL_CHOICES: Choice<ExpeditioningGoal>[] = [
  { value: 'next-level', label: 'Next level' },
  { value: 'count', label: 'Expeditions' },
  { value: 'stopped', label: 'Until stopped' },
];

export const DEFAULT_COUNT = 3;

const IDLE_STATUS = 'off';
const RUNNING_STATUS = 'running';
const FAILED_STATUS = 'failed';
const WAIT_STEP = 'wait';

// A running run says what it does; a failed one, why it failed.
function getDetail(run: DrillRunView) {
  if (run.status === RUNNING_STATUS) return run.step?.reason ?? null;
  return run.status === FAILED_STATUS ? run.reason : null;
}

// Null when the bot has no Expeditioning drill to start.
export function getExpeditioningView(
  snapshot: DrillsSnapshot,
  player: PlayerDrillsView,
): ExpeditioningView | null {
  const drill = snapshot.drills.find((candidate) => candidate.id === EXPEDITIONING_DRILL_ID);
  if (!drill?.implemented) return null;

  // Runs arrive newest first; an active run outranks a newer finished one.
  const runs = player.runs.filter((run) => run.drillId === EXPEDITIONING_DRILL_ID);
  const run = runs.find(isActiveRun) ?? runs[0];
  if (!run) {
    return { status: IDLE_STATUS, detail: null, until: null, active: false, action: 'start' };
  }

  const running = run.status === RUNNING_STATUS;
  return {
    status: run.status,
    detail: getDetail(run),
    until: running && run.step?.kind === WAIT_STEP ? (run.step.until ?? null) : null,
    active: isActiveRun(run),
    action: getAction(run),
  };
}

// What the panel's pickers send with a start.
export function buildExpeditioningOptions(
  expedition: string,
  goal: ExpeditioningGoal,
  count: number,
): ExpeditioningOptions {
  const picked = expedition === AUTO_EXPEDITION ? null : expedition;
  if (goal === 'count') {
    return { expedition: picked, until: { kind: goal, count: Math.max(1, Math.floor(count)) } };
  }
  return { expedition: picked, until: { kind: goal } };
}
