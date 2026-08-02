import { asc, eq } from 'drizzle-orm';

const ORDINAL_VALUE = 'ordinal';
const EMERGENCY_VALUE = 'emergency';
const TIMED_VALUE = 'timed';
const NOT_DUE_VALUE = 'not-due';
const URGENT_PRECEDENCE_VALUE = 'urgent-precedence';
const TIMED_PRECEDENCE_VALUE = 'timed-precedence';
const ALL_PAUSE_SCOPE = 'all';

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
): SchedulerInspectionEntry[] =>
  scheduler.listLane(lane).map((row, index) => ({
    id: row.legacy_id ?? `out:${row.id}`,
    backend: lane,
    message: row.message,
    position: index,
    priority: lane === ORDINAL_VALUE ? row.priority : undefined,
    scheduledAt: row.available_at ? new Date(row.available_at) : undefined,
    eligibleAt: row.available_at ? new Date(row.available_at) : undefined,
    originOccurrenceId: row.origin_occurrence_id ?? undefined,
    originSeriesId: row.origin_series_id ?? undefined,
    blockedBy:
      (lane === EMERGENCY_VALUE
        ? paused.filter((item): boolean => item.scope === ALL_PAUSE_SCOPE)
        : paused
      ).length > 0
        ? (lane === EMERGENCY_VALUE
            ? paused.filter((item): boolean => item.scope === ALL_PAUSE_SCOPE)
            : paused
          ).map((item): string => `pause:${item.reason}`)
        : [],
  }));

// oxlint-disable-next-line max-lines-per-function
export const createSchedulerInspection = (
  scheduler: MessageScheduler,
): SchedulerInspection => {
  const paused = scheduler.getPauseState();
  const emergency = inspectLane(scheduler, 'emergency', paused);
  const urgent = inspectLane(scheduler, 'urgent', paused);
  const timed = [
    ...inspectLane(scheduler, 'timed', paused),
    ...scheduler.db
      .select()
      .from(scheduledActions)
      .where(eq(scheduledActions.status, 'active'))
      .orderBy(asc(scheduledActions.next_run_at))
      .all()
      .map(
        (row, index): SchedulerInspectionEntry => ({
          id: row.id,
          backend: TIMED_VALUE,
          message: row.message,
          position: index,
          scheduledAt: new Date(row.next_run_at),
          eligibleAt: new Date(row.next_run_at),
          originSeriesId: row.id,
          blockedBy: [
            ...(paused.length > 0
              ? paused.map((item): string => `pause:${item.reason}`)
              : []),
            ...(Date.parse(row.next_run_at) > scheduler.nowMs()
              ? [NOT_DUE_VALUE]
              : []),
            ...(urgent.length > 0 ? [URGENT_PRECEDENCE_VALUE] : []),
          ],
        }),
      ),
  ];
  const ordinal = inspectLane(scheduler, 'ordinal', paused);
  if (urgent.length > 0 || timed.length > 0) {
    for (const entry of ordinal) {
      if (urgent.length > 0) entry.blockedBy.push(URGENT_PRECEDENCE_VALUE);
      else entry.blockedBy.push(TIMED_PRECEDENCE_VALUE);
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
    nextCandidate: paused.some(
      (item): boolean => item.scope === ALL_PAUSE_SCOPE,
    )
      ? null
      : (emergency[0] ??
        (paused.length > 0
          ? null
          : (urgent[0] ?? timed[0] ?? ordinal[0] ?? null))),
    emergency,
    urgent,
    timed,
    ordinal,
  };
};
