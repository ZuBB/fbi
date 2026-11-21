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
  // The latest profile reply with every award, level-up and prestige since;
  // null until the game has sent one.
  profile: {
    level: number;
    // 0 below the first prestige; the game then shows no ★.
    prestigeLevel: number;
    // 0 below the first extended prestige; the game then shows no ✦.
    extendedPrestigeLevel: number;
    // The running XP total, kept up to date with every award since the
    // latest profile reply; null when that reply predates reading XP.
    xp: number | null;
  } | null;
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
