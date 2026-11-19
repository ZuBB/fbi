import { eq } from 'drizzle-orm';

import type {
  BadCatchPenalty,
  BadCatchVariant,
} from '../../../shared/protocol/bad-catch.js';
import type { AppDatabase } from '../client.js';
import { badCatches, type BadCatchRow } from '../schema.js';

export type NewBadCatch = {
  messageId: string;
  playerLogin: string;
  playerId: string | null;
  penalty: BadCatchPenalty;
  variant: BadCatchVariant;
  muteSeconds: number | null;
  cooldownMultiplier: number | null;
  text: string;
  occurredAt: string;
  createdAt: string;
};

export class BadCatchesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried message keeps its first row; false means it was already there.
  record(badCatch: NewBadCatch): boolean {
    const result = this.db
      .insert(badCatches)
      .values({
        message_id: badCatch.messageId,
        player_login: badCatch.playerLogin,
        player_id: badCatch.playerId,
        penalty: badCatch.penalty,
        variant: badCatch.variant,
        mute_seconds: badCatch.muteSeconds,
        cooldown_multiplier: badCatch.cooldownMultiplier,
        text: badCatch.text,
        occurred_at: badCatch.occurredAt,
        created_at: badCatch.createdAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  findByMessageId(messageId: string): BadCatchRow | null {
    return (
      this.db
        .select()
        .from(badCatches)
        .where(eq(badCatches.message_id, messageId))
        .get() ?? null
    );
  }

  findById(id: number): BadCatchRow | null {
    return (
      this.db.select().from(badCatches).where(eq(badCatches.id, id)).get() ??
      null
    );
  }
}
