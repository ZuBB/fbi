import {
  and,
  asc,
  eq,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

import type {
  AquariumFish,
  FishKind,
  FishRarity,
} from '../../../shared/protocol/fish.js';
import type { AppDatabase } from '../client.js';
import { fishCatches, type FishCatchRow } from '../schema.js';

export type FishCatch = FishKind & {
  messageId: string;
  playerId: string;
  rarity: FishRarity;
  fur: number | null;
  xp: number | null;
  occurredAt: string;
};

export type FishSeedRow = AquariumFish & { count: number };

// SQLite's two-argument max() is NULL when either side is, so NULL means
// "nothing seen yet" here.
const keepMax = (column: SQLiteColumn, excluded: string): SQL =>
  sql`case when ${column} is null then excluded.${sql.raw(excluded)}
    when excluded.${sql.raw(excluded)} is null then ${column}
    else max(${column}, excluded.${sql.raw(excluded)}) end`;

export class FishCatchesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried message changes nothing: the row remembers the catch it
  // counted last, and the same kind is never caught twice in a row that fast.
  recordCatch(fishCatch: FishCatch): boolean {
    const result = this.db
      .insert(fishCatches)
      .values({
        player_id: fishCatch.playerId,
        fish_name: fishCatch.name,
        emoji: fishCatch.emoji,
        rarity: fishCatch.rarity,
        count: 1,
        max_fur: fishCatch.fur,
        max_xp: fishCatch.xp,
        last_message_id: fishCatch.messageId,
        created_at: fishCatch.occurredAt,
        updated_at: fishCatch.occurredAt,
      })
      .onConflictDoUpdate({
        target: [fishCatches.player_id, fishCatches.fish_name],
        set: {
          count: sql`${fishCatches.count} + 1`,
          // The catch emoji wins over the aquarium one; they differ for lanterns.
          emoji: sql`coalesce(excluded.emoji, ${fishCatches.emoji})`,
          rarity: sql`excluded.rarity`,
          max_fur: keepMax(fishCatches.max_fur, 'max_fur'),
          max_xp: keepMax(fishCatches.max_xp, 'max_xp'),
          last_message_id: sql`excluded.last_message_id`,
          updated_at: sql`excluded.updated_at`,
        },
        setWhere: sql`${fishCatches.last_message_id} is not excluded.last_message_id`,
      })
      .run();

    return result.changes > 0;
  }

  // A new kind always has one catch; the catch message usually wrote it first.
  recordNewKind(playerId: string, kind: FishKind, at: string): boolean {
    const result = this.db
      .insert(fishCatches)
      .values({
        player_id: playerId,
        fish_name: kind.name,
        emoji: kind.emoji,
        count: 1,
        created_at: at,
        updated_at: at,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  // Fills only what is missing; kinds without a row are left alone.
  fillGroups(
    playerId: string,
    fish: readonly AquariumFish[],
    at: string,
  ): void {
    this.db.transaction((tx): void => {
      for (const kind of fish) {
        tx.update(fishCatches)
          .set({
            aquarium_group: sql`coalesce(${fishCatches.aquarium_group}, ${kind.group})`,
            emoji: sql`coalesce(${fishCatches.emoji}, ${kind.emoji})`,
            updated_at: at,
          })
          .where(
            and(
              eq(fishCatches.player_id, playerId),
              eq(fishCatches.fish_name, kind.name),
              or(isNull(fishCatches.aquarium_group), isNull(fishCatches.emoji)),
            ),
          )
          .run();
      }
    });
  }

  counts(playerId: string): Map<string, number> {
    const rows = this.db
      .select({ name: fishCatches.fish_name, count: fishCatches.count })
      .from(fishCatches)
      .where(eq(fishCatches.player_id, playerId))
      .all();

    return new Map(rows.map((row): [string, number] => [row.name, row.count]));
  }

  list(playerId: string): FishCatchRow[] {
    return this.db
      .select()
      .from(fishCatches)
      .where(eq(fishCatches.player_id, playerId))
      .orderBy(asc(fishCatches.fish_name))
      .all();
  }

  // TEMPORARY (fish seeding): only the one-time seed writes notes.
  isSeeded(playerId: string): boolean {
    const row = this.db
      .select({ name: fishCatches.fish_name })
      .from(fishCatches)
      .where(
        and(eq(fishCatches.player_id, playerId), isNotNull(fishCatches.notes)),
      )
      .limit(1)
      .get();

    return row !== undefined;
  }

  // TEMPORARY (fish seeding): replaces the counts with the estimate.
  seed(
    playerId: string,
    rows: readonly FishSeedRow[],
    notes: string,
    at: string,
  ): void {
    this.db.transaction((tx): void => {
      for (const row of rows) {
        tx.insert(fishCatches)
          .values({
            player_id: playerId,
            fish_name: row.name,
            emoji: row.emoji,
            aquarium_group: row.group,
            count: row.count,
            notes,
            created_at: at,
            updated_at: at,
          })
          .onConflictDoUpdate({
            target: [fishCatches.player_id, fishCatches.fish_name],
            set: {
              count: sql`excluded.count`,
              emoji: sql`coalesce(${fishCatches.emoji}, excluded.emoji)`,
              aquarium_group: sql`excluded.aquarium_group`,
              notes: sql`excluded.notes`,
              updated_at: sql`excluded.updated_at`,
            },
          })
          .run();
      }
    });
  }
}
