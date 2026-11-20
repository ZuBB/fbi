import { useEffect, useState } from 'react';

import { getCountdownDisplay } from '@/src/content/overlay/countdown';
import {
  DRILL_ACTION_LABELS,
  getActiveDrillId,
  getDrillControlRows,
  getPlayerNote,
  selectDrillRow,
} from '@/src/content/overlay/drill-controls';
import { getExpeditioningView } from '@/src/content/overlay/expeditioning';
import { ExpeditioningControls } from '@/src/content/overlay/ExpeditioningControls';
import type { OverlayActions } from '@/src/content/overlay/overlay-actions';
import { getPlayerOptionLabel } from '@/src/content/overlay/player-label';
import { getStage, type StageDisplay } from '@/src/content/overlay/stage';
import type { DrillsSnapshot, PlayerDrillsView } from '@/src/shared/protocol/drills';

type PlayerControlsProps = {
  snapshot: DrillsSnapshot;
  player: PlayerDrillsView;
  drillId: string | null;
  connected: boolean;
  actions: OverlayActions;
  onSelectPlayer: (playerId: string, activeDrillId: string | null) => void;
  onSelectDrill: (drillId: string) => void;
};

type StageRowProps = {
  snapshot: DrillsSnapshot;
  player: PlayerDrillsView;
};

const OVERDUE_TEXT = 'overdue';

function getRemainingText(stage: StageDisplay, nowMs: number) {
  if (stage.overdue) return OVERDUE_TEXT;
  if (!stage.until) return null;
  return getCountdownDisplay(stage.until, nowMs).text;
}

// Ticks on its own so the rest of the panel re-renders only on bot events.
function StageRow({ snapshot, player }: StageRowProps) {
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const stage = getStage(snapshot, player);
  const remaining = getRemainingText(stage, nowMs);

  return (
    <div className="fisherman-row">
      <span className="fisherman-label">Stage</span>
      <span className="fisherman-stage" title={stage.label}>{stage.label}</span>
      {remaining && <time data-overdue={stage.overdue}>{remaining}</time>}
    </div>
  );
}

export function PlayerControls({
  snapshot,
  player,
  drillId,
  connected,
  actions,
  onSelectPlayer,
  onSelectDrill,
}: PlayerControlsProps) {
  const rows = getDrillControlRows(snapshot, player);
  const drill = selectDrillRow(rows, drillId);
  const note = getPlayerNote(player);
  const expeditioning = getExpeditioningView(snapshot, player);

  return (
    <>
      <div className="fisherman-row">
        <label className="fisherman-label" htmlFor="fisherman-player">Player</label>
        <select
          id="fisherman-player"
          value={player.playerId}
          onChange={(event) => {
            const playerId = event.target.value;
            onSelectPlayer(playerId, getActiveDrillId(snapshot, playerId));
          }}
        >
          {snapshot.players.map((option, index) => (
            <option key={option.playerId} value={option.playerId}>
              {getPlayerOptionLabel(option, index)}
            </option>
          ))}
        </select>
        {note && <span className="fisherman-note">{note}</span>}
      </div>

      {drill && (
        <div className="fisherman-row">
          <label className="fisherman-label" htmlFor="fisherman-drill">Drill</label>
          <select
            id="fisherman-drill"
            value={drill.drillId}
            onChange={(event) => onSelectDrill(event.target.value)}
          >
            {rows.map((row) => (
              <option key={row.drillId} value={row.drillId}>{row.name}</option>
            ))}
          </select>
          <span
            className="fisherman-status"
            data-status={drill.status}
            title={drill.reason ?? undefined}
          >
            {drill.status}
          </span>
          <button
            type="button"
            className="fisherman-drill-action"
            data-action={drill.action ?? 'stop'}
            disabled={!connected || !drill.action}
            onClick={() => {
              if (!drill.action) return;
              // Pin the drill so the selection cannot move under a second click.
              onSelectDrill(drill.drillId);
              actions.controlDrill(drill.action, player.playerId, drill.drillId);
            }}
          >
            {DRILL_ACTION_LABELS[drill.action ?? 'stop']}
          </button>
        </div>
      )}

      {expeditioning && (
        <ExpeditioningControls
          // A fresh block per player, so one player's picks are not sent for another.
          key={player.playerId}
          view={expeditioning}
          playerId={player.playerId}
          connected={connected}
          actions={actions}
        />
      )}

      <StageRow snapshot={snapshot} player={player} />
    </>
  );
}
