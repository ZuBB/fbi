import type { AppDatabase } from '../../infra/db/index.js';
import type { DrillsSnapshot } from '../../shared/protocol/drills.js';
import { runOnce } from './control-requests.js';
import type { ControlOutcome } from './lifecycle.js';
import type { PlayerDispatcher } from './player-dispatcher.js';

const START_ACTION = 'start';
const STOP_ACTION = 'stop';
const NOTHING_TO_SEND = 'Nothing to send';

type PlayerControlOptions = {
  db: AppDatabase;
  now: () => Date;
  resolve: (playerId?: string) => PlayerDispatcher | null;
  snapshot: () => DrillsSnapshot;
  wake: () => void;
};

// The one port through which anything outside the dispatcher changes intent:
// the overlay websocket today, a team dispatcher later.
export class PlayerControl {
  constructor(private readonly options: PlayerControlOptions) {}

  snapshot(): DrillsSnapshot {
    return this.options.snapshot();
  }

  // Options only for a drill that takes them; see Drill.configure.
  start(
    requestId: string,
    drillId: string,
    playerId?: string,
    options?: unknown,
  ): ControlOutcome {
    return this.change(requestId, START_ACTION, drillId, playerId, options);
  }

  stop(requestId: string, drillId: string, playerId?: string): ControlOutcome {
    return this.change(requestId, STOP_ACTION, drillId, playerId);
  }

  // Manual commands take the slot too, so they never interleave with drills.
  manualCommand(text: string, playerId?: string): ControlOutcome {
    const dispatcher = this.options.resolve(playerId);

    if (!dispatcher || !text.trim()) {
      return { ok: false, error: NOTHING_TO_SEND };
    }

    dispatcher.queueManualCommand(text);
    this.options.wake();

    return { ok: true };
  }

  private change(
    requestId: string,
    action: typeof START_ACTION | typeof STOP_ACTION,
    drillId: string,
    playerId?: string,
    options?: unknown,
  ): ControlOutcome {
    const dispatcher = this.options.resolve(playerId);

    if (!dispatcher) {
      return { ok: false, error: `Unknown player: ${playerId}` };
    }

    const now = this.options.now();
    // The options are part of the request: a retry with other options is
    // refused as another action.
    const payload = { action, drillId, playerId: dispatcher.playerId, options };

    try {
      return runOnce(this.options.db, requestId, payload, now, () =>
        action === START_ACTION
          ? dispatcher.lifecycle.start(drillId, now, options)
          : dispatcher.lifecycle.stop(drillId, now),
      );
    } catch (error) {
      return { ok: false, error: String(error) };
    } finally {
      this.options.wake();
    }
  }
}
