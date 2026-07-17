import type {
  PauseState, PersistentMessageRow, SchedulerInspection, SchedulerInspectionEntry, TimedEntry,
} from './scheduler.types.js';
import { OUTGOING_ID_PREFIX } from './scheduler.utils.js';

type InspectionInput = {
  now: number;
  paused: PauseState[];
  remainingMs: number;
  urgentRows: PersistentMessageRow[];
  timedEntries: TimedEntry[];
  ordinalRows: PersistentMessageRow[];
};

export const createInspection = (input: InspectionInput): SchedulerInspection => {
  const globalBlocks = [
    ...(input.paused.length > 0 ? ['paused'] : []),
    ...(input.remainingMs > 0 ? ['throttled'] : []),
  ];
  const urgent = input.urgentRows.map((row, index) => inspectPersistent(row, index, input.now, globalBlocks));
  const timed = input.timedEntries.map((entry, index) => inspectTimed(
    entry, index, input.now, globalBlocks, urgent.length > 0,
  ));
  const ordinalBlocks = [
    ...globalBlocks,
    ...(urgent.length > 0 ? ['urgent-precedence'] : []),
    ...(timed.some((entry) => entry.scheduledAt!.getTime() <= input.now) ? ['timed-precedence'] : []),
  ];
  const ordinal = input.ordinalRows.map((row, index) =>
    inspectPersistent(row, index, input.now, ordinalBlocks));
  return { inspectedAt: new Date(input.now), paused: input.paused,
    throttle: { remainingMs: input.remainingMs,
      nextAttemptAt: new Date(input.now + input.remainingMs) },
    nextCandidate: selectNext(input, urgent, timed, ordinal), urgent, timed, ordinal };
};

const inspectPersistent = (row: PersistentMessageRow, position: number, now: number,
  inheritedBlocks: string[]): SchedulerInspectionEntry => {
  const eligibleAtMs = row.next_attempt_at ? Date.parse(row.next_attempt_at) : now;
  return { id: `${OUTGOING_ID_PREFIX}${row.id}`, backend: row.backend, message: row.message,
    position, priority: row.backend === 'ordinal' ? row.priority : undefined,
    eligibleAt: Number.isFinite(eligibleAtMs) ? new Date(eligibleAtMs) : undefined,
    originOccurrenceId: row.origin_occurrence_id ?? undefined,
    originSeriesId: row.origin_series_id ?? undefined,
    blockedBy: [...inheritedBlocks,
      ...(Number.isFinite(eligibleAtMs) && eligibleAtMs > now ? ['retry-backoff'] : [])] };
};

const inspectTimed = (entry: TimedEntry, position: number, now: number,
  inheritedBlocks: string[], hasUrgent: boolean): SchedulerInspectionEntry => ({
  id: entry.occurrenceId, backend: 'timed', message: entry.message.message, position,
  scheduledAt: entry.nextAt, eligibleAt: entry.nextAt, originOccurrenceId: entry.occurrenceId,
  originSeriesId: entry.schedule.type === 'series' ? entry.id : undefined,
  blockedBy: [...inheritedBlocks, ...(entry.nextAt.getTime() > now ? ['not-due'] : []),
    ...(hasUrgent && entry.nextAt.getTime() <= now ? ['urgent-precedence'] : [])],
});

const isAvailable = (entry: SchedulerInspectionEntry): boolean => entry.blockedBy.length === 0;

const selectNext = (input: InspectionInput, urgent: SchedulerInspectionEntry[],
  timed: SchedulerInspectionEntry[], ordinal: SchedulerInspectionEntry[]): SchedulerInspectionEntry | null => {
  if (input.paused.length > 0 || input.remainingMs > 0) return null;
  return urgent.find(isAvailable) ?? timed.find(isAvailable) ?? ordinal.find(isAvailable) ?? null;
};
