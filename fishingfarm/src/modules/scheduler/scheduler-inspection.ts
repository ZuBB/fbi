import type { MessageScheduler } from './message-scheduler.js';
import type {
  PauseState,
  SchedulerInspection,
  SchedulerInspectionEntry,
  SchedulerLane,
} from './scheduler.types.js';
import { OUTGOING_ID_PREFIX } from './scheduler.utils.js';

const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const ALL_PAUSE_SCOPE = 'all';

// Emergency work is held only by a hard pause; urgent work by any pause.
const blockingPauses = (
  lane: SchedulerLane,
  paused: PauseState[],
): PauseState[] =>
  lane === EMERGENCY_VALUE
    ? paused.filter((item): boolean => item.scope === ALL_PAUSE_SCOPE)
    : paused;

const inspectLane = (
  scheduler: MessageScheduler,
  lane: SchedulerLane,
  paused: PauseState[],
): SchedulerInspectionEntry[] => {
  const blockedBy = blockingPauses(lane, paused).map(
    (item): string => `pause:${item.reason}`,
  );
  return scheduler.listLane(lane).map((row, index) => ({
    id: `${OUTGOING_ID_PREFIX}${row.id}`,
    backend: lane,
    message: row.message,
    position: index,
    originOccurrenceId: row.origin_occurrence_id ?? undefined,
    blockedBy: [...blockedBy],
  }));
};

const findNextCandidate = (
  paused: PauseState[],
  emergency: SchedulerInspectionEntry[],
  urgent: SchedulerInspectionEntry[],
): SchedulerInspectionEntry | null => {
  if (paused.some((item): boolean => item.scope === ALL_PAUSE_SCOPE)) {
    return null;
  }
  if (emergency[0]) return emergency[0];
  return paused.length > 0 ? null : (urgent[0] ?? null);
};

export const createSchedulerInspection = (
  scheduler: MessageScheduler,
): SchedulerInspection => {
  const paused = scheduler.getPauseState();
  const emergency = inspectLane(scheduler, EMERGENCY_VALUE, paused);
  const urgent = inspectLane(scheduler, URGENT_VALUE, paused);
  const remainingMs = scheduler.millisecondsUntilNextAttempt();
  return {
    inspectedAt: new Date(scheduler.nowMs()),
    paused,
    throttle: {
      remainingMs,
      nextAttemptAt: new Date(scheduler.nowMs() + remainingMs),
    },
    nextCandidate: findNextCandidate(paused, emergency, urgent),
    emergency,
    urgent,
  };
};
