import { and, asc, count, desc, eq, gte, lt, lte } from 'drizzle-orm';

import { SeaBossOutcome } from '../../../shared/protocol/sea-boss.js';
import type { AppDatabase } from '../client.js';
import {
  seaBosses,
  seaBossHits,
  seaBossHitsStats,
  type SeaBossHitRow,
  type SeaBossHitsStatsRow,
  type SeaBossRow,
} from '../schema.js';

export type NewSeaBoss = {
  messageId: string;
  kind: string;
  hp: number | null;
  appearedAt: string;
  statedSeconds: number | null;
};

export type NewSeaBossHit = {
  seaBossId: number;
  messageId: string;
  player: string;
  damage: number;
};

export type SeaBossClosing = {
  outcome: Exclude<SeaBossOutcome, SeaBossOutcome.Active>;
  livedSeconds: number | null;
};

export type SeaBossPlayerStats = {
  player: string;
  totalHits: number;
  totalDamage: number;
  avgDamage: number;
  minDamage: number;
  maxDamage: number;
};

export class SeaBossesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried announcement keeps its first row; created is false then.
  recordAppearance(boss: NewSeaBoss): { row: SeaBossRow; created: boolean } {
    const result = this.db
      .insert(seaBosses)
      .values({
        message_id: boss.messageId,
        kind: boss.kind,
        hp: boss.hp,
        appeared_at: boss.appearedAt,
        stated_seconds: boss.statedSeconds,
      })
      .onConflictDoNothing()
      .run();
    const row = this.db
      .select()
      .from(seaBosses)
      .where(eq(seaBosses.message_id, boss.messageId))
      .get();

    if (!row) {
      throw new Error(`Sea boss ${boss.messageId} was not stored`);
    }

    return { row, created: result.changes > 0 };
  }

  // Still marked active, though a later boss has appeared.
  listActiveBefore(appearedAt: string): SeaBossRow[] {
    return this.db
      .select()
      .from(seaBosses)
      .where(
        and(
          eq(seaBosses.outcome, SeaBossOutcome.Active),
          lt(seaBosses.appeared_at, appearedAt),
        ),
      )
      .orderBy(asc(seaBosses.appeared_at))
      .all();
  }

  // The boss a hit or an end broadcast at this time belongs to.
  latestAppearedBy(at: string): SeaBossRow | null {
    return (
      this.db
        .select()
        .from(seaBosses)
        .where(lte(seaBosses.appeared_at, at))
        .orderBy(desc(seaBosses.appeared_at), desc(seaBosses.id))
        .get() ?? null
    );
  }

  findById(id: number): SeaBossRow | null {
    return (
      this.db.select().from(seaBosses).where(eq(seaBosses.id, id)).get() ?? null
    );
  }

  // A retried hit reply keeps its first row; false means it was already there.
  recordHit(hit: NewSeaBossHit): boolean {
    const result = this.db
      .insert(seaBossHits)
      .values({
        sea_boss_id: hit.seaBossId,
        message_id: hit.messageId,
        player: hit.player,
        damage: hit.damage,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  countHits(seaBossId: number): number {
    return (
      this.db
        .select({ hits: count() })
        .from(seaBossHits)
        .where(eq(seaBossHits.sea_boss_id, seaBossId))
        .get()?.hits ?? 0
    );
  }

  // The hits of a fight still going on, in the order they came.
  listHits(seaBossId: number): SeaBossHitRow[] {
    return this.db
      .select()
      .from(seaBossHits)
      .where(eq(seaBossHits.sea_boss_id, seaBossId))
      .orderBy(asc(seaBossHits.id))
      .all();
  }

  // Ends an active boss, stores each player's stats and deletes the boss's
  // hits, all at once. False means the boss had ended already, and nothing
  // changed.
  close(
    id: number,
    closing: SeaBossClosing,
    stats: SeaBossPlayerStats[],
  ): boolean {
    return this.db.transaction((tx): boolean => {
      const ended = tx
        .update(seaBosses)
        .set({ outcome: closing.outcome, lived_seconds: closing.livedSeconds })
        .where(
          and(
            eq(seaBosses.id, id),
            eq(seaBosses.outcome, SeaBossOutcome.Active),
          ),
        )
        .run();

      if (ended.changes === 0) return false;

      if (stats.length > 0) {
        tx.insert(seaBossHitsStats)
          .values(
            stats.map((player) => ({
              sea_boss_id: id,
              player: player.player,
              total_hits: player.totalHits,
              total_damage: player.totalDamage,
              avg_damage: player.avgDamage,
              min_damage: player.minDamage,
              max_damage: player.maxDamage,
            })),
          )
          .onConflictDoNothing()
          .run();
      }
      tx.delete(seaBossHits).where(eq(seaBossHits.sea_boss_id, id)).run();

      return true;
    });
  }

  // Each player's stats on an ended boss, the hardest hitter first.
  listStats(seaBossId: number): SeaBossHitsStatsRow[] {
    return this.db
      .select()
      .from(seaBossHitsStats)
      .where(eq(seaBossHitsStats.sea_boss_id, seaBossId))
      .orderBy(
        desc(seaBossHitsStats.total_damage),
        asc(seaBossHitsStats.player),
      )
      .all();
  }

  // Oldest first.
  listAppearedBetween(from: string, to: string): SeaBossRow[] {
    return this.db
      .select()
      .from(seaBosses)
      .where(
        and(gte(seaBosses.appeared_at, from), lte(seaBosses.appeared_at, to)),
      )
      .orderBy(asc(seaBosses.appeared_at), asc(seaBosses.id))
      .all();
  }

  listRecent(limit: number): SeaBossRow[] {
    return this.db
      .select()
      .from(seaBosses)
      .orderBy(desc(seaBosses.appeared_at), desc(seaBosses.id))
      .limit(limit)
      .all();
  }
}
