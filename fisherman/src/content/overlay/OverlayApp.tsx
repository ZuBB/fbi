import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';

import type { SessionStore } from '@/src/content/state/session-store';
import { getCountdownDisplay } from '@/src/content/overlay/countdown';

type OverlayAppProps = {
  store: SessionStore;
  sendCommand: (command: string) => void;
};

export function OverlayApp({ store, sendCommand }: OverlayAppProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [command, setCommand] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.nextCommandSendAt]);
  const countdown = getCountdownDisplay(state.nextCommandSendAt, nowMs);
  const submitCommand = (event: FormEvent) => {
    event.preventDefault();
    const nextCommand = command.trim();
    if (!nextCommand) return;
    sendCommand(nextCommand);
    setCommand('');
  };

  return (
    <div className="fisherman-panel">
      <div className="fisherman-body">
        <div className="fisherman-heading">
          <strong>Fisherman</strong>
          <span data-state={state.controlConnection}>{state.controlConnection}</span>
        </div>

        <div className="fisherman-next-command">
          <span>Next command</span>
          <div>
            <time>{countdown.text}</time>
            {!countdown.expired && state.nextCommand && (
              <strong>{state.nextCommand}</strong>
            )}
          </div>
        </div>

        <form className="fisherman-command" onSubmit={submitCommand}>
          <label htmlFor="fisherman-command-input">Manual chat command</label>
          <div>
            <input
              id="fisherman-command-input"
              type="text"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              placeholder="!fish"
              autoComplete="off"
            />
            <button type="submit" disabled={!command.trim()}>Send</button>
          </div>
        </form>

        <div className="fisherman-log">
          <span className="fisherman-log-title">Recent events</span>
          <ul>
            {state.logs.slice(0, 3).map((entry) => (
              <li key={entry.id} data-level={entry.level}>
                <time>{new Date(entry.timestamp).toLocaleTimeString()}</time>
                <span>{entry.message}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default OverlayApp;
