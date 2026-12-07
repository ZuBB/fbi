import type { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';

export type SchedulerId = string;
// Probe rows test a mute or an absent game; only they pass those pauses.
export type SchedulerLane = 'emergency' | 'urgent' | 'probe';

export type SchedulerMessageInput =
  | string
  | {
      channel?: string;
      message: string;
      skipCommandSending?: boolean;
      originOccurrenceId?: string;
      playerId?: string;
      executionId?: string;
      expiresAt?: Date;
      // The earliest send time; unset sends as soon as the lane allows.
      notBefore?: Date;
      deliveryMode?: DeliveryMode;
    };

export type ResolvedMessage = {
  channel: string;
  message: string;
  skipCommandSending: boolean;
  originOccurrenceId?: string;
  playerId?: string;
  executionId?: string;
  expiresAt?: Date;
  notBefore?: Date;
  deliveryMode?: DeliveryMode;
};

export type ClaimedSchedulerMessage = {
  id: SchedulerId;
  channel: string;
  message: string;
  skipCommandSending: boolean;
  source: SchedulerLane;
  attemptCount: number;
  originOccurrenceId?: string;
  executionId?: string;
  playerId?: string;
  // Set only on a resend of an unconfirmed ensure-mode command.
  resend?: true;
};

export type PauseScope = 'normal' | 'all';
export type PauseState = {
  reason: string;
  // Null when the pause holds every player.
  playerId: string | null;
  scope: PauseScope;
  until: Date | null;
};
export type SchedulerInspectionEntry = {
  id: SchedulerId;
  backend: SchedulerLane;
  message: string;
  position: number;
  originOccurrenceId?: string;
  blockedBy: string[];
};
export type SchedulerInspection = {
  inspectedAt: Date;
  paused: PauseState[];
  throttle: { remainingMs: number; nextAttemptAt: Date };
  nextCandidate: SchedulerInspectionEntry | null;
  emergency: SchedulerInspectionEntry[];
  urgent: SchedulerInspectionEntry[];
};
