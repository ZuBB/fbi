import {
  DEFAULT_PREFERENCES,
  type OverlayPreferences,
} from '@/src/content/state/overlay-preferences';
import type { DrillsSnapshot } from '@/src/shared/protocol/drills';
import type { ConnectionState } from '@/src/shared/protocol/ws';

export type SessionLogEntry = {
  id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
};

export type SessionState = {
  controlConnection: ConnectionState;
  botState: string;
  drills: DrillsSnapshot | null;
  preferences: OverlayPreferences;
  logs: SessionLogEntry[];
};

type SessionStateListener = () => void;

export type SessionStore = ReturnType<typeof createSessionStore>;

const MAX_LOG_ENTRIES = 8;

export function createSessionStore(initial?: Partial<SessionState>) {
  let state: SessionState = {
    controlConnection: 'idle',
    botState: 'unknown',
    drills: null,
    preferences: DEFAULT_PREFERENCES,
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
