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
  // From the latest profile reply; null until the game has sent one.
  profile: {
    level: number;
    // 0 below the first prestige; the game then shows no ★.
    prestigeLevel: number;
    // 0 below the first extended prestige; the game then shows no ✦.
    extendedPrestigeLevel: number;
    // XP within the level; null in profiles recorded before it was read.
    xp: number | null;
  } | null;
  startup: { status: string; reason: string | null };
  location: string | null;
  occupation: { kind: string; endsAt: string; overdue: boolean } | null;
  pendingCommand: { command: string; since: string } | null;
  paused: boolean;
  runs: DrillRunView[];
};

// Start options of the Expeditioning drill; fishingfarm's
// shared/protocol/expeditions.ts holds the same shape.
export type ExpeditioningOptions = {
  // An expedition id such as 'ruins'; null lets the drill pick.
  expedition: string | null;
  until:
    | { kind: 'next-level' }
    | { kind: 'count'; count: number }
    | { kind: 'stopped' };
};

export type DrillsSnapshot = {
  drills: DrillDefinitionView[];
  players: PlayerDrillsView[];
};
