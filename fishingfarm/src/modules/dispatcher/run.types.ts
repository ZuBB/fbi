import type { DrillKind, DrillPhase, StepKind } from '../drills/drill.js';

export enum RunStatus {
  // A blocking replacement waiting for the previous drill's stop sequence.
  Queued = 'queued',
  Starting = 'starting',
  Running = 'running',
  Stopping = 'stopping',
  Stopped = 'stopped',
  Completed = 'completed',
  Failed = 'failed',
}

export const ACTIVE_STATUSES = [
  RunStatus.Queued,
  RunStatus.Starting,
  RunStatus.Running,
  RunStatus.Stopping,
];

// What the run said on its last step; a display cache, not progress.
export type StepSnapshot = {
  kind: StepKind;
  reason?: string;
  command?: string;
  until?: string;
};

export type Run = {
  id: string;
  playerId: string;
  drillId: string;
  kind: DrillKind;
  status: RunStatus;
  phase: DrillPhase;
  // Position in the pre-loop or stop sequence.
  cursor: number;
  memory: unknown;
  lastStep: StepSnapshot | null;
  reason: string | null;
  // Not asked again until then, after a command came back without an answer.
  retryAt: Date | null;
  bootId: string | null;
  createdAt: Date;
  startedAt: Date | null;
  updatedAt: Date;
  endedAt: Date | null;
};

export const isActive = (run: Run): boolean =>
  ACTIVE_STATUSES.includes(run.status);
