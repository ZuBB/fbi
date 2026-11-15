import { PlayersRepository, type AppDatabase } from '../../infra/db/index.js';
import type {
  DrillRunView,
  DrillsSnapshot,
  PlayerDrillsView,
} from '../../shared/protocol/drills.js';
import type { CommandSlot } from '../command-slot/command-slot.js';
import { DRILLS } from '../drills/registry.js';
import type { PlayerDispatcher } from './player-dispatcher.js';
import type { Run } from './run.types.js';

// Recent finished runs stay visible so failures and stop reasons can be read.
const RECENT_RUNS = 12;

const toRunView = (run: Run): DrillRunView => ({
  id: run.id,
  drillId: run.drillId,
  status: run.status,
  phase: run.phase,
  cursor: run.cursor,
  step: run.lastStep,
  reason: run.reason,
  startedAt: run.startedAt?.toISOString() ?? null,
  updatedAt: run.updatedAt.toISOString(),
  endedAt: run.endedAt?.toISOString() ?? null,
});

export const buildDrillsSnapshot = (options: {
  db: AppDatabase;
  dispatchers: PlayerDispatcher[];
  paused: (playerId: string) => boolean;
  slot: CommandSlot;
}): DrillsSnapshot => {
  const players = new PlayersRepository(options.db);

  return {
    drills: DRILLS.map((drill) => ({
      id: drill.id,
      name: drill.name,
      kind: drill.kind,
      implemented: drill.implemented,
    })),
    players: options.dispatchers.map((dispatcher): PlayerDrillsView => {
      const { playerId } = dispatcher;
      // An open panel asks every second, so this reuses the dispatcher's read.
      const place = dispatcher.latestPlace();
      const startup = dispatcher.lifecycle.startupRun();
      const pending = options.slot.pending(playerId);

      return {
        playerId,
        login: players.findById(playerId)?.login ?? playerId,
        profile: place.profile?.value ?? null,
        startup: {
          status: dispatcher.lifecycle.startupState(),
          reason: startup?.reason ?? null,
        },
        location: place.location?.value ?? null,
        occupation: place.occupation
          ? {
              kind: place.occupation.kind,
              endsAt: place.occupation.endsAt.toISOString(),
              overdue: place.occupation.overdue,
            }
          : null,
        pendingCommand: pending
          ? { command: pending.command_id, since: pending.created_at }
          : null,
        paused: options.paused(playerId),
        runs: dispatcher.runs.recent(playerId, RECENT_RUNS).map(toRunView),
      };
    }),
  };
};
