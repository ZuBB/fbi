import type { DrillsSnapshot } from './drills.js';

// What the overlay reports about the page and its video with a stream frame.
export type ScreenshotDetails = Record<string, unknown>;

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
  | { type: 'bot.action'; action: string; payload?: unknown }
  | {
      // The overlay's answer to screenshot.capture.
      type: 'screenshot.result';
      requestId: string;
      ok: boolean;
      // A data URL, such as 'data:image/jpeg;base64,...'.
      image?: string;
      error?: string;
      details?: ScreenshotDetails;
    };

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
    }
  // Asks every overlay for a frame of the stream; each answers with
  // screenshot.result.
  | { type: 'screenshot.capture'; requestId: string; label: string };
