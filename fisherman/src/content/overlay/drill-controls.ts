import type {
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '@/src/shared/protocol/drills';

export type DrillAction = 'start' | 'stop';

export type DrillControlRow = {
  drillId: string;
  name: string;
  status: string;
  reason: string | null;
  active: boolean;
  // Null while a run is finishing its stop sequence.
  action: DrillAction | null;
};

export const DRILL_ACTION_LABELS: Record<DrillAction, string> = {
  start: 'Start',
  stop: 'Stop',
};

export const STARTUP_KIND = 'startup';
export const BLOCKING_KIND = 'blocking';

const STOPPING_STATUS = 'stopping';
const ACTIVE_STATUSES = ['queued', 'starting', 'running', STOPPING_STATUS];
const COMPLETED_STARTUP = 'completed';
const IDLE_STATUS = 'off';

export function isActiveRun(run: DrillRunView) {
  return ACTIVE_STATUSES.includes(run.status);
}

export function getAction(run: DrillRunView | undefined): DrillAction | null {
  if (!run || !isActiveRun(run)) return 'start';
  return run.status === STOPPING_STATUS ? null : 'stop';
}

// Case-insensitive by name; the id breaks ties so equal names keep one order.
function compareRows(left: DrillControlRow, right: DrillControlRow) {
  return (
    left.name.localeCompare(right.name, undefined, { sensitivity: 'accent' }) ||
    left.drillId.localeCompare(right.drillId)
  );
}

export function getDrillControlRows(
  snapshot: DrillsSnapshot,
  player: PlayerDrillsView,
): DrillControlRow[] {
  // Initial and background drills start by themselves; only blocking ones are picked by hand.
  return snapshot.drills
    .filter((drill) => drill.implemented && drill.kind === BLOCKING_KIND)
    .map((drill) => {
      const runs = player.runs.filter((run) => run.drillId === drill.id);
      // Runs arrive newest first; an active run outranks a newer finished one.
      const run = runs.find(isActiveRun) ?? runs[0];
      return {
        drillId: drill.id,
        name: drill.name,
        status: run?.status ?? IDLE_STATUS,
        reason: run?.reason ?? null,
        active: run ? isActiveRun(run) : false,
        action: getAction(run),
      };
    })
    // Sorts the mapped copy, so the snapshot keeps the backend's order.
    .sort(compareRows);
}

// A remembered player that left the snapshot falls back to the first one.
export function selectPlayer(
  snapshot: DrillsSnapshot | null,
  playerId: string | null,
): PlayerDrillsView | null {
  const players = snapshot?.players ?? [];
  return players.find((player) => player.playerId === playerId) ?? players[0] ?? null;
}

// A newly picked player shows the drill it runs now, not the one picked for it last time.
export function getActiveDrillId(
  snapshot: DrillsSnapshot,
  playerId: string,
): string | null {
  const player = snapshot.players.find((candidate) => candidate.playerId === playerId);
  if (!player) return null;
  return getDrillControlRows(snapshot, player).find((row) => row.active)?.drillId ?? null;
}

// Without a remembered drill, the first active one is the likeliest to stop.
export function selectDrillRow(
  rows: DrillControlRow[],
  drillId: string | null,
): DrillControlRow | null {
  return (
    rows.find((row) => row.drillId === drillId) ??
    rows.find((row) => row.active) ??
    rows[0] ??
    null
  );
}

// Drills only progress after startup completes and while the bot is not paused.
export function getPlayerNote(player: PlayerDrillsView): string | null {
  if (player.paused) return 'paused';
  if (player.startup.status === COMPLETED_STARTUP) return null;
  return `startup ${player.startup.status}`;
}

export function getPlayerLogin(
  snapshot: DrillsSnapshot | null,
  playerId: string,
) {
  const player = snapshot?.players.find(
    (candidate) => candidate.playerId === playerId,
  );
  return player?.login ?? playerId;
}

export function describeDrillRequest(
  snapshot: DrillsSnapshot | null,
  action: DrillAction,
  playerId: string,
  drillId: string,
) {
  const drill = snapshot?.drills.find((candidate) => candidate.id === drillId);
  return `${DRILL_ACTION_LABELS[action]} ${drill?.name ?? drillId} for ${getPlayerLogin(snapshot, playerId)}`;
}
