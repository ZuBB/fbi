import { asc, eq } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import {
  badCatches,
  muteProbes,
  outgoingCommands,
  type MuteProbeRow,
} from '../schema.js';

export type MuteProbeStage = MuteProbeRow['stage'];
export type MuteProbeOutcome = MuteProbeRow['outcome'];

export type NewMuteProbe = {
  badCatchId: number;
  playerId: string;
  stage: MuteProbeStage;
  outgoingCommandId: number;
  scheduledAt: string;
  expiresAt: string;
  createdAt: string;
};

export type MuteProbeResolution = {
  outcome: Exclude<MuteProbeOutcome, 'pending'>;
  attemptedAt: string | null;
  remainingSeconds: number | null;
  measuredMuteSeconds: number | null;
  twitchMessage: string | null;
  resolvedAt: string;
};

// A pending probe with what its send and its catch say so far. The outgoing
// row is null once retention has pruned it.
export type PendingMuteProbe = {
  probe: MuteProbeRow;
  delivery: {
    status: string;
    lastError: string | null;
    lastAttemptAt: string | null;
    sentAt: string | null;
  } | null;
  badCatch: {
    variant: string;
    muteSeconds: number | null;
    occurredAt: string;
  } | null;
};

const PENDING_VALUE = 'pending';

export class MuteProbesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried message adds nothing: a catch has one probe per stage.
  create(probe: NewMuteProbe): boolean {
    const result = this.db
      .insert(muteProbes)
      .values({
        bad_catch_id: probe.badCatchId,
        player_id: probe.playerId,
        stage: probe.stage,
        outgoing_command_id: probe.outgoingCommandId,
        scheduled_at: probe.scheduledAt,
        expires_at: probe.expiresAt,
        created_at: probe.createdAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  listPendingWithDelivery(): PendingMuteProbe[] {
    return this.db
      .select({
        probe: muteProbes,
        status: outgoingCommands.status,
        lastError: outgoingCommands.last_error,
        lastAttemptAt: outgoingCommands.last_attempt_at,
        sentAt: outgoingCommands.sent_at,
        variant: badCatches.variant,
        muteSeconds: badCatches.mute_seconds,
        caughtAt: badCatches.occurred_at,
      })
      .from(muteProbes)
      .leftJoin(
        outgoingCommands,
        eq(outgoingCommands.id, muteProbes.outgoing_command_id),
      )
      .leftJoin(badCatches, eq(badCatches.id, muteProbes.bad_catch_id))
      .where(eq(muteProbes.outcome, PENDING_VALUE))
      .orderBy(asc(muteProbes.scheduled_at), asc(muteProbes.id))
      .all()
      .map((row) => ({
        probe: row.probe,
        delivery:
          row.status === null
            ? null
            : {
                status: row.status,
                lastError: row.lastError,
                lastAttemptAt: row.lastAttemptAt,
                sentAt: row.sentAt,
              },
        badCatch:
          row.variant === null || row.caughtAt === null
            ? null
            : {
                variant: row.variant,
                muteSeconds: row.muteSeconds,
                occurredAt: row.caughtAt,
              },
      }));
  }

  resolve(id: number, resolution: MuteProbeResolution): void {
    this.db
      .update(muteProbes)
      .set({
        outcome: resolution.outcome,
        attempted_at: resolution.attemptedAt,
        remaining_seconds: resolution.remainingSeconds,
        measured_mute_seconds: resolution.measuredMuteSeconds,
        twitch_message: resolution.twitchMessage,
        resolved_at: resolution.resolvedAt,
      })
      .where(eq(muteProbes.id, id))
      .run();
  }
}
