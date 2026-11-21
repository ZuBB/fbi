import { asc, eq } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import {
  profileReconciliations,
  type ProfileReconciliationRow,
} from '../schema.js';

export type ProfileLevels = {
  level: number;
  prestigeLevel: number;
  extendedPrestigeLevel: number;
  xp: number | null;
};

// A message that may have paid XP the chat never named; a channel-wide one has
// its type under a 'shared:' prefix.
export type ProfileSuspect = {
  type: string;
  at: string;
  text: string;
};

export type NewProfileReconciliation = {
  messageId: string;
  playerId: string;
  repliedAt: string;
  previousMessageId: string;
  previousRepliedAt: string;
  estimated: ProfileLevels;
  actual: ProfileLevels;
  xpGap: number | null;
  shownXp: number;
  xpBookActive: boolean;
  events: Record<string, number>;
  suspects: ProfileSuspect[];
  createdAt: string;
};

export class ProfileReconciliationsRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried reply keeps its first row; false means it was already there.
  record(reconciliation: NewProfileReconciliation): boolean {
    const { actual, estimated } = reconciliation;
    const result = this.db
      .insert(profileReconciliations)
      .values({
        message_id: reconciliation.messageId,
        player_id: reconciliation.playerId,
        replied_at: reconciliation.repliedAt,
        previous_message_id: reconciliation.previousMessageId,
        previous_replied_at: reconciliation.previousRepliedAt,
        estimated_level: estimated.level,
        estimated_prestige_level: estimated.prestigeLevel,
        estimated_extended_prestige_level: estimated.extendedPrestigeLevel,
        estimated_xp: estimated.xp,
        level: actual.level,
        prestige_level: actual.prestigeLevel,
        extended_prestige_level: actual.extendedPrestigeLevel,
        xp: actual.xp,
        xp_gap: reconciliation.xpGap,
        shown_xp: reconciliation.shownXp,
        xp_book_active: reconciliation.xpBookActive,
        events: JSON.stringify(reconciliation.events),
        suspects: JSON.stringify(reconciliation.suspects),
        created_at: reconciliation.createdAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  findByPlayer(playerId: string): ProfileReconciliationRow[] {
    return this.db
      .select()
      .from(profileReconciliations)
      .where(eq(profileReconciliations.player_id, playerId))
      .orderBy(asc(profileReconciliations.replied_at))
      .all();
  }
}
