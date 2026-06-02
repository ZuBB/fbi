import type { ConnectionState } from '@/src/shared/protocol/ws';

export type SessionLogEntry = {
  id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
};

export type SessionState = {
  overlayExpanded: boolean;
  chatConnection: ConnectionState;
  controlConnection: ConnectionState;
  botState: string;
  lastChatEventAt: number | null;
  lastChatPreview: string | null;
  logs: SessionLogEntry[];
};

type SessionStateListener = () => void;

export type SessionStore = ReturnType<typeof createSessionStore>;

const MAX_LOG_ENTRIES = 8;

export function createSessionStore(initial?: Partial<SessionState>) {
  let state: SessionState = {
    overlayExpanded: false,
    chatConnection: 'idle',
    controlConnection: 'idle',
    botState: 'unknown',
    lastChatEventAt: null,
    lastChatPreview: null,
    logs: [],
    ...initial,
  };

  const listeners = new Set<SessionStateListener>();

  const emit = () => {
    listeners.forEach((listener) => listener());
  };

  const patch = (
    next:
      | Partial<SessionState>
      | ((current: SessionState) => Partial<SessionState>),
  ) => {
    const patchValue = typeof next === 'function' ? next(state) : next;
    state = { ...state, ...patchValue };
    emit();
  };

  return {
    getSnapshot: () => state,
    subscribe(listener: SessionStateListener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    patch,
    setOverlayExpanded(overlayExpanded: boolean) {
      patch({ overlayExpanded });
    },
    pushLog(level: SessionLogEntry['level'], message: string) {
      patch((current) => ({
        logs: [
          {
            id: crypto.randomUUID(),
            level,
            message,
            timestamp: Date.now(),
          },
          ...current.logs,
        ].slice(0, MAX_LOG_ENTRIES),
      }));
    },
  };
}
