export type DrillDefinitionView = {
  id: string;
  name: string;
  kind: string;
  implemented: boolean;
};

export type DrillRunView = {
  id: string;
  drillId: string;
  status: string;
  phase: string;
  cursor: number;
  // What the run is doing or waiting for, from its last step.
  step: {
    kind: string;
    reason?: string;
    command?: string;
    until?: string;
  } | null;
  reason: string | null;
  startedAt: string | null;
  updatedAt: string;
  endedAt: string | null;
};

export type PlayerDrillsView = {
  playerId: string;
  login: string;
  startup: { status: string; reason: string | null };
  location: string | null;
  occupation: { kind: string; endsAt: string; overdue: boolean } | null;
  pendingCommand: { command: string; since: string } | null;
  paused: boolean;
  runs: DrillRunView[];
};

export type DrillsSnapshot = {
  drills: DrillDefinitionView[];
  players: PlayerDrillsView[];
};
