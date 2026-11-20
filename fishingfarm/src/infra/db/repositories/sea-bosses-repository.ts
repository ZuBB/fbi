import { and, asc, count, desc, eq, gte, lt, lte, sql, sum } from 'drizzle-orm';

import {
  ACTIVE_OUTCOME,
  UNKNOWN_OUTCOME,
  type SeaBossAttacker,
} from '../../../shared/protocol/sea-boss.js';
import type { AppDatabase } from '../client.js';
import {
  seaBossHits,
  seaBosses,
  type SeaBossHitRow,
  type SeaBossRow,
} from '../schema.js';

export type NewSeaBoss = {
  messageId: string;
  name: string;
  marker: string | null;
  announcedHp: number | null;
  announcedMinutes: number | null;
  appearedAt: string;
  createdAt: string;
};

export type NewSeaBossHit = {
  seaBossId: number;
  messageId: string;
  playerLogin: string;
  playerId: string | null;
  marker: string | null;
  damage: number;
  hpLeft: number;
  hpMax: number;
  occurredAt: string;
  createdAt: string;
};

export type SeaBossEnd = {
  outcome: 'defeated' | 'fled';
  endedAt: string;
  endMessageId: string;
  endText: string;
  participants: number | null;
  rewardEach: number | null;
  topAttackers: SeaBossAttacker[] | null;
  damagePercent: number | null;
  rewardedFighters: number | null;
  minHitsForReward: number | null;
  penalizedIdlers: number | null;
  idlerPenalty: number | null;
  updatedAt: string;
};

export type SeaBossFighter = {
  playerLogin: string;
  playerId: string | null;
  hits: number;
  damage: number;
};

export class SeaBossesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried announcement keeps its first row; created is false then.
  recordAppearance(boss: NewSeaBoss): { row: SeaBossRow; created: boolean } {
    const result = this.db
      .insert(seaBosses)
      .values({
        message_id: boss.messageId,
        name: boss.name,
        marker: boss.marker,
        announced_hp: boss.announcedHp,
        announced_minutes: boss.announcedMinutes,
        appeared_at: boss.appearedAt,
        created_at: boss.createdAt,
        updated_at: boss.createdAt,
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
          eq(seaBosses.outcome, ACTIVE_OUTCOME),
          lt(seaBosses.appeared_at, appearedAt),
        ),
      )
      .orderBy(asc(seaBosses.appeared_at))
      .all();
  }

  markUnknown(id: number, updatedAt: string): void {
    this.db
      .update(seaBosses)
      .set({ outcome: UNKNOWN_OUTCOME, updated_at: updatedAt })
      .where(and(eq(seaBosses.id, id), eq(seaBosses.outcome, ACTIVE_OUTCOME)))
      .run();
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
        player_login: hit.playerLogin,
        player_id: hit.playerId,
        marker: hit.marker,
        damage: hit.damage,
        hp_left: hit.hpLeft,
        hp_max: hit.hpMax,
        occurred_at: hit.occurredAt,
        created_at: hit.createdAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  setObservedHp(id: number, hp: number, updatedAt: string): void {
    this.db
      .update(seaBosses)
      .set({ observed_hp: hp, updated_at: updatedAt })
      .where(eq(seaBosses.id, id))
      .run();
  }

  // Only an active boss ends; false means it had ended already.
  end(id: number, end: SeaBossEnd): boolean {
    const result = this.db
      .update(seaBosses)
      .set({
        outcome: end.outcome,
        ended_at: end.endedAt,
        end_message_id: end.endMessageId,
        end_text: end.endText,
        participants: end.participants,
        reward_each: end.rewardEach,
        top_attackers: end.topAttackers
          ? JSON.stringify(end.topAttackers)
          : null,
        damage_percent: end.damagePercent,
        rewarded_fighters: end.rewardedFighters,
        min_hits_for_reward: end.minHitsForReward,
        penalized_idlers: end.penalizedIdlers,
        idler_penalty: end.idlerPenalty,
        updated_at: end.updatedAt,
      })
      .where(and(eq(seaBosses.id, id), eq(seaBosses.outcome, ACTIVE_OUTCOME)))
      .run();

    return result.changes > 0;
  }

  // Each player's hits on one boss, the hardest hitter first.
  listFighters(seaBossId: number): SeaBossFighter[] {
    const damage = sql<number>`coalesce(${sum(seaBossHits.damage)}, 0)`.mapWith(
      Number,
    );

    return this.db
      .select({
        playerLogin: seaBossHits.player_login,
        playerId: sql<string | null>`max(${seaBossHits.player_id})`,
        hits: count(),
        damage,
      })
      .from(seaBossHits)
      .where(eq(seaBossHits.sea_boss_id, seaBossId))
      .groupBy(seaBossHits.player_login)
      .orderBy(desc(damage), asc(seaBossHits.player_login))
      .all();
  }

  listHits(seaBossId: number): SeaBossHitRow[] {
    return this.db
      .select()
      .from(seaBossHits)
      .where(eq(seaBossHits.sea_boss_id, seaBossId))
      .orderBy(asc(seaBossHits.occurred_at), asc(seaBossHits.id))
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
