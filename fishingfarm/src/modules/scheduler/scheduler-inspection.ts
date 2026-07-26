import { asc, eq } from 'drizzle-orm';

import { scheduledActions } from '../../infra/db/schema.js';
import type { MessageScheduler } from './message-scheduler.js';
import type {
  PauseState,
  SchedulerInspection,
  SchedulerInspectionEntry,
} from './scheduler.types.js';

const inspectLane = (
  scheduler: MessageScheduler,
  lane: 'emergency' | 'urgent' | 'timed' | 'ordinal',
  paused: PauseState[],
): SchedulerInspectionEntry[] => scheduler.listLane(lane).map((row, index) => ({
  id: row.legacy_id ?? `out:${row.id}`,
  backend: lane,
  message: row.message,
  position: index,
  priority: lane === 'ordinal' ? row.priority : undefined,
  scheduledAt: row.available_at ? new Date(row.available_at) : undefined,
  eligibleAt: row.available_at ? new Date(row.available_at) : undefined,
  originOccurrenceId: row.origin_occurrence_id ?? undefined,
  originSeriesId: row.origin_series_id ?? undefined,
  blockedBy: lane !== 'emergency' && paused.length > 0
    ? paused.map((item): string => `pause:${item.reason}`)
    : [],
}));

// oxlint-disable-next-line max-lines-per-function
export const createSchedulerInspection = (scheduler: MessageScheduler): SchedulerInspection => {
  const paused = scheduler.getPauseState();
  const emergency = inspectLane(scheduler, 'emergency', paused);
  const urgent = inspectLane(scheduler, 'urgent', paused);
  const timed = [
    ...inspectLane(scheduler, 'timed', paused),
    ...scheduler.db.select().from(scheduledActions)
      .where(eq(scheduledActions.status, 'active'))
      .orderBy(asc(scheduledActions.next_run_at))
      .all()
      .map((row, index): SchedulerInspectionEntry => ({
        id: row.id,
        backend: 'timed',
        message: row.message,
        position: index,
        scheduledAt: new Date(row.next_run_at),
        eligibleAt: new Date(row.next_run_at),
        originSeriesId: row.id,
        blockedBy: [
          ...(paused.length > 0 ? paused.map((item): string => `pause:${item.reason}`) : []),
          ...(Date.parse(row.next_run_at) > scheduler.nowMs() ? ['not-due'] : []),
          ...(urgent.length > 0 ? ['urgent-precedence'] : []),
        ],
      })),
  ];
  const ordinal = inspectLane(scheduler, 'ordinal', paused);
  if (urgent.length > 0 || timed.length > 0) {
    for (const entry of ordinal) {
      if (urgent.length > 0) entry.blockedBy.push('urgent-precedence');
      else entry.blockedBy.push('timed-precedence');
    }
  }
  const remainingMs = scheduler.millisecondsUntilNextAttempt();
  return {
    inspectedAt: new Date(scheduler.nowMs()),
    paused,
    throttle: {
      remainingMs,
      nextAttemptAt: new Date(scheduler.nowMs() + remainingMs),
    },
    nextCandidate: emergency[0] ?? (paused.length > 0
      ? null
      : urgent[0] ?? timed[0] ?? ordinal[0] ?? null),
    emergency,
    urgent,
    timed,
    ordinal,
  };
};
