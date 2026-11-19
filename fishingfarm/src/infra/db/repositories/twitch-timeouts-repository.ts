import type { AppDatabase } from '../client.js';
import { twitchTimeouts, type TwitchTimeoutRow } from '../schema.js';

export type NewTwitchTimeout = {
  targetLogin: string;
  targetUserId: string | null;
  playerId: string | null;
  kind: TwitchTimeoutRow['kind'];
  durationSeconds: number | null;
  occurredAt: string;
  observedByPlayerId: string;
  recordedAt: string;
};

export class TwitchTimeoutsRepository {
  constructor(private readonly db: AppDatabase) {}

  // Every connection sees the same event; false means another one stored it.
  record(timeout: NewTwitchTimeout): boolean {
    const result = this.db
      .insert(twitchTimeouts)
      .values({
        target_login: timeout.targetLogin,
        target_user_id: timeout.targetUserId,
        player_id: timeout.playerId,
        kind: timeout.kind,
        duration_seconds: timeout.durationSeconds,
        occurred_at: timeout.occurredAt,
        observed_by_player_id: timeout.observedByPlayerId,
        recorded_at: timeout.recordedAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }
}
