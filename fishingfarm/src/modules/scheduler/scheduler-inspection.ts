import type {
  EmergencyMessageRow, PauseState, PersistentMessageRow, SchedulerInspection,
  SchedulerInspectionEntry, TimedEntry,
} from './scheduler.types.js';
import { EMERGENCY_ID_PREFIX, OUTGOING_ID_PREFIX } from './scheduler.utils.js';

type InspectionInput = {
  now: number;
  emergencyRows: EmergencyMessageRow[];
  paused: PauseState[];
  remainingMs: number;
  urgentRows: PersistentMessageRow[];
  timedEntries: TimedEntry[];
  ordinalRows: PersistentMessageRow[];
};

export const createInspection = (input: InspectionInput): SchedulerInspection => {
  const throttleBlocks = input.remainingMs > 0 ? ['throttled'] : [];
  const emergency = input.emergencyRows.map((row, index) => ({
    id: `${EMERGENCY_ID_PREFIX}${row.id}`,
    backend: 'emergency' as const,
    message: row.message,
    position: index,
    eligibleAt: retryAt(row.next_attempt_at, input.now),
    blockedBy: [...throttleBlocks, ...retryBlock(row.next_attempt_at, input.now)],
  }));
  const hasEligibleEmergency = emergency.some(
    (entry): boolean => !entry.blockedBy.includes('retry-backoff'),
  );
  const globalBlocks = [
    ...(input.paused.length > 0 ? ['paused'] : []),
    ...throttleBlocks,
    ...(hasEligibleEmergency ? ['emergency-precedence'] : []),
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
    nextCandidate: selectNext(input, emergency, urgent, timed, ordinal),
    emergency, urgent, timed, ordinal };
};

const retryAt = (value: string | null, now: number): Date | undefined => {
  const parsed = value ? Date.parse(value) : now;
  return Number.isFinite(parsed) ? new Date(parsed) : undefined;
};

const retryBlock = (value: string | null, now: number): string[] => {
  const parsed = value ? Date.parse(value) : now;
  return Number.isFinite(parsed) && parsed > now ? ['retry-backoff'] : [];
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

const selectNext = (input: InspectionInput, emergency: SchedulerInspectionEntry[],
  urgent: SchedulerInspectionEntry[], timed: SchedulerInspectionEntry[],
  ordinal: SchedulerInspectionEntry[]): SchedulerInspectionEntry | null => {
  if (input.remainingMs > 0) return null;
  const emergencyCandidate = emergency.find(isAvailable);
  if (emergencyCandidate) return emergencyCandidate;
  if (input.paused.length > 0) return null;
  return urgent.find(isAvailable) ?? timed.find(isAvailable) ?? ordinal.find(isAvailable) ?? null;
};
