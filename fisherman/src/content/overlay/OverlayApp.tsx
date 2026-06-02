import { useSyncExternalStore } from 'react';

import type { SessionStore } from '@/src/content/state/session-store';

type OverlayAppProps = {
  store: SessionStore;
};

const formatTimestamp = (timestamp: number | null) => {
  if (!timestamp) {
    return 'No chat yet';
  }

  return new Date(timestamp).toLocaleTimeString();
};

export function OverlayApp({ store }: OverlayAppProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);

  return (
    <div
      className={`fisherman-panel ${state.overlayExpanded ? 'is-expanded' : 'is-collapsed'}`}
    >
      <button
        className="fisherman-handle"
        type="button"
        onClick={() => store.setOverlayExpanded(!state.overlayExpanded)}
      >
        <span>Fisherman</span>
        <span className="fisherman-handle-state">
          {state.overlayExpanded ? 'Hide' : 'Open'}
        </span>
      </button>

      {state.overlayExpanded ? (
        <div className="fisherman-body">
          <div className="fisherman-section">
            <div className="fisherman-metric">
              <span>Chat WS</span>
              <strong data-state={state.chatConnection}>{state.chatConnection}</strong>
            </div>
            <div className="fisherman-metric">
              <span>Control WS</span>
              <strong data-state={state.controlConnection}>
                {state.controlConnection}
              </strong>
            </div>
            <div className="fisherman-metric">
              <span>Bot state</span>
              <strong>{state.botState}</strong>
            </div>
            <div className="fisherman-metric">
              <span>Last chat</span>
              <strong>{formatTimestamp(state.lastChatEventAt)}</strong>
            </div>
          </div>

          <div className="fisherman-section fisherman-actions">
            <button type="button" disabled>
              Start
            </button>
            <button type="button" disabled>
              Pause
            </button>
            <button type="button" disabled>
              Resume
            </button>
            <button type="button" disabled>
              Stop
            </button>
          </div>

          <div className="fisherman-section fisherman-chat-preview">
            <span>Latest chat</span>
            <p>{state.lastChatPreview ?? 'Waiting for messages...'}</p>
          </div>

          <div className="fisherman-section fisherman-log">
            <span>Recent events</span>
            <ul>
              {state.logs.length > 0 ? (
                state.logs.map((entry) => (
                  <li key={entry.id} data-level={entry.level}>
                    <time>{new Date(entry.timestamp).toLocaleTimeString()}</time>
                    <span>{entry.message}</span>
                  </li>
                ))
              ) : (
                <li data-level="info">
                  <time>now</time>
                  <span>Overlay ready</span>
                </li>
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default OverlayApp;
