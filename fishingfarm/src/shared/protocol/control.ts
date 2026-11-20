import type { DrillsSnapshot } from './drills.js';

export type ControlCommand =
  | {
      type: 'chat.command';
      command: string;
      requestId?: string;
      // Dispatcher mode only; the default player when omitted.
      playerId?: string;
    }
  | { type: 'drills.snapshot' }
  | {
      type: 'drills.start';
      requestId: string;
      drillId: string;
      playerId?: string;
      // For a drill that takes start options, such as Expeditioning.
      options?: unknown;
    }
  | {
      type: 'drills.stop';
      requestId: string;
      drillId: string;
      playerId?: string;
    }
  | { type: 'bot.start' }
  | { type: 'bot.stop' }
  | { type: 'bot.pause' }
  | { type: 'bot.resume' }
  | { type: 'bot.action'; action: string; payload?: unknown };

export type ControlEvent =
  | {
      type: 'connection.state';
      state: 'connecting' | 'open' | 'closed' | 'error';
    }
  | { type: 'bot.state'; state: string; details?: unknown }
  | { type: 'bot.log'; level: 'info' | 'warn' | 'error'; message: string }
  | {
      type: 'scheduler.next-command';
      command: string | null;
      sendAt: string | null;
    }
  | { type: 'drills.snapshot'; snapshot: DrillsSnapshot }
  | {
      type: 'drills.result';
      requestId: string;
      ok: boolean;
      runId?: string;
      error?: string;
    };
