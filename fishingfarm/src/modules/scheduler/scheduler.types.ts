export type OrdinalPriority = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type SchedulerId = string;
export type PersistentBackend = 'urgent' | 'ordinal';

export type SchedulerMessageInput =
  | string
  | {
      channel?: string;
      message: string;
      skipCommandSending?: boolean;
      originOccurrenceId?: string;
      originSeriesId?: string;
      requiredPosition?: 'shore' | 'water';
      playerId?: string;
      executionId?: string;
      expiresAt?: Date;
    };

export type ResolvedMessage = {
  channel: string;
  message: string;
  skipCommandSending: boolean;
  originOccurrenceId?: string;
  originSeriesId?: string;
  requiredPosition?: 'shore' | 'water';
  playerId?: string;
  executionId?: string;
  expiresAt?: Date;
};

export type TimedSchedule =
  | { type: 'once'; at: Date }
  | { type: 'series'; everySeconds: number; startAt?: Date; endAt?: Date };

// TODO 'series' thing is bad/deprecated thing. need to get rid of it
export type TimedMessageOptions = (
  | { id?: string; schedule: Extract<TimedSchedule, { type: 'once' }> }
  | { id: string; schedule: Extract<TimedSchedule, { type: 'series' }> }
) & {
  reviveCancelled?: boolean;
};

export type ReconsiderReason =
  | 'urgent-took-opportunity'
  | 'maintenance'
  | 'ban'
  | 'restart'
  | 'runtime-delay';
export type ReconsiderContext = {
  reason: ReconsiderReason;
  occurrenceId: string;
  seriesId?: string;
  scheduledAt: Date;
  reconsideredAt: Date;
  blockedUntil?: Date;
};
export type ReconsiderHandler = (
  context: ReconsiderContext,
) => void | Promise<void>;

export type TimedEntry = {
  id: string;
  message: ResolvedMessage;
  schedule: TimedSchedule;
  nextAt: Date;
  occurrenceId: string;
};

export type ClaimedSchedulerMessage = {
  id: SchedulerId;
  channel: string;
  message: string;
  skipCommandSending: boolean;
  source: 'emergency' | 'urgent' | 'timed' | 'ordinal';
  attemptCount: number;
  originOccurrenceId?: string;
  originSeriesId?: string;
  requiredPosition?: 'shore' | 'water';
  executionId?: string;
  playerId?: string;
};

export type RemoveResult = 'removed' | 'conflict' | 'not-found';
export type PauseScope = 'normal' | 'all';
export type PauseState = {
  reason: string;
  scope: PauseScope;
  until: Date | null;
};
export type SchedulerInspectionEntry = {
  id: SchedulerId;
  backend: 'emergency' | 'urgent' | 'timed' | 'ordinal';
  message: string;
  position: number;
  priority?: number;
  scheduledAt?: Date;
  eligibleAt?: Date;
  originOccurrenceId?: string;
  originSeriesId?: string;
  blockedBy: string[];
};
export type SchedulerInspection = {
  inspectedAt: Date;
  paused: PauseState[];
  throttle: { remainingMs: number; nextAttemptAt: Date };
  nextCandidate: SchedulerInspectionEntry | null;
  emergency: SchedulerInspectionEntry[];
  urgent: SchedulerInspectionEntry[];
  timed: SchedulerInspectionEntry[];
  ordinal: SchedulerInspectionEntry[];
};
