import { useState, useSyncExternalStore, type FormEvent } from 'react';

import { selectPlayer } from '@/src/content/overlay/drill-controls';
import type { OverlayActions } from '@/src/content/overlay/overlay-actions';
import { PlayerControls } from '@/src/content/overlay/PlayerControls';
import { usePanelDrag } from '@/src/content/overlay/use-panel-drag';
import type { SessionStore } from '@/src/content/state/session-store';
import { runtimeConfig } from '@/src/shared/config/runtime';
import type { PlayerDrillsView } from '@/src/shared/protocol/drills';

type OverlayAppProps = {
  store: SessionStore;
  actions: OverlayActions;
};

type CommandRowProps = {
  player: PlayerDrillsView | null;
  actions: OverlayActions;
};

function CommandRow({ player, actions }: CommandRowProps) {
  const [command, setCommand] = useState('');
  const submitCommand = (event: FormEvent) => {
    event.preventDefault();
    const nextCommand = command.trim();
    if (!nextCommand) return;
    actions.sendCommand(nextCommand, player?.playerId);
    setCommand('');
  };

  return (
    <form className="fisherman-row" onSubmit={submitCommand}>
      <label className="fisherman-label" htmlFor="fisherman-command-input">Command</label>
      <input
        id="fisherman-command-input"
        type="text"
        value={command}
        onChange={(event) => setCommand(event.target.value)}
        placeholder={player ? `Chat as ${player.login}` : 'Chat command'}
        autoComplete="off"
      />
      <button type="submit" disabled={!command.trim()}>Send</button>
    </form>
  );
}

export function OverlayApp({ store, actions }: OverlayAppProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { drills, preferences } = state;
  const player = selectPlayer(drills, preferences.playerId);
  const latest = state.logs[0];
  const drag = usePanelDrag(preferences.position, (position) =>
    actions.updatePreferences({ position }),
  );
  const rememberDrill = (playerId: string, drillId: string) => ({
    ...preferences.drillIds,
    [playerId]: drillId,
  });

  return (
    <div className="fisherman-panel" ref={drag.panelRef} style={drag.panelStyle}>
      <div className="fisherman-header">
        <button
          type="button"
          className="fisherman-grip"
          aria-label="Move panel"
          title="Drag to move the panel. Double-click to put it back in the corner."
          data-dragging={drag.dragging}
          {...drag.gripHandlers}
        >
          ⋮⋮
        </button>
        <span className="fisherman-dot" data-state={state.controlConnection} />
        <strong title={runtimeConfig.dashboard.socket.url}>
          {runtimeConfig.dashboard.serverHost}
        </strong>
        <span className="fisherman-connection" data-state={state.controlConnection}>
          {state.controlConnection}
        </span>
        <button
          type="button"
          className="fisherman-collapse"
          aria-label={preferences.collapsed ? 'Expand panel' : 'Collapse panel'}
          aria-expanded={!preferences.collapsed}
          onClick={() => actions.updatePreferences({ collapsed: !preferences.collapsed })}
        >
          {preferences.collapsed ? '+' : '−'}
        </button>
      </div>

      {!preferences.collapsed && (
        <div className="fisherman-body">
          {drills && player && (
            <PlayerControls
              snapshot={drills}
              player={player}
              drillId={preferences.drillIds[player.playerId] ?? null}
              connected={state.controlConnection === 'open'}
              actions={actions}
              // With no active drill, the player keeps the drill picked for it last time.
              onSelectPlayer={(playerId, activeDrillId) =>
                actions.updatePreferences(
                  activeDrillId
                    ? { playerId, drillIds: rememberDrill(playerId, activeDrillId) }
                    : { playerId },
                )
              }
              onSelectDrill={(drillId) =>
                actions.updatePreferences({ drillIds: rememberDrill(player.playerId, drillId) })
              }
            />
          )}

          <CommandRow player={player} actions={actions} />

          {latest && (
            <div className="fisherman-feedback" data-level={latest.level}>
              <time>{new Date(latest.timestamp).toLocaleTimeString()}</time>
              <span title={latest.message}>{latest.message}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default OverlayApp;
