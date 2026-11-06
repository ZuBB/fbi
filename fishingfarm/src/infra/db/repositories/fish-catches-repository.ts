import {
  and,
  asc,
  eq,
  getColumns,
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
import {
  fishCatches,
  fishKinds,
  type FishCatchRow,
  type FishKindRow,
} from '../schema.js';

export type FishCatch = FishKind & {
  messageId: string;
  playerId: string;
  // Trash has none.
  rarity: FishRarity | null;
  fur: number | null;
  xp: number | null;
  occurredAt: string;
};

// A player's catches of one kind, with what is known about the kind.
export type PlayerFishCatch = FishCatchRow &
  Pick<FishKindRow, 'emoji' | 'aquarium_group' | 'rarity'> & {
    fish_name: string;
  };

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

// SQLite's two-argument max() is NULL when either side is, so NULL means
// "nothing seen yet" here.
const keepMax = (column: SQLiteColumn, excluded: string): SQL =>
  sql`case when ${column} is null then excluded.${sql.raw(excluded)}
    when excluded.${sql.raw(excluded)} is null then ${column}
    else max(${column}, excluded.${sql.raw(excluded)}) end`;

const findKindId = (tx: Transaction, name: string): number => {
  const kind = tx
    .select({ id: fishKinds.id })
    .from(fishKinds)
    .where(eq(fishKinds.name, name))
    .get();

  if (!kind) {
    throw new Error(`Fish kind ${name} is missing.`);
  }

  return kind.id;
};

export class FishCatchesRepository {
  constructor(private readonly db: AppDatabase) {}

  // A retried message changes nothing: the row remembers the catch it
  // counted last, and the same kind is never caught twice in a row that fast.
  recordCatch(fishCatch: FishCatch): boolean {
    return this.db.transaction((tx): boolean => {
      const emoji = sql`coalesce(excluded.emoji, ${fishKinds.emoji})`;
      const rarity = sql`coalesce(excluded.rarity, ${fishKinds.rarity})`;

      tx.insert(fishKinds)
        .values({
          name: fishCatch.name,
          emoji: fishCatch.emoji,
          rarity: fishCatch.rarity,
          created_at: fishCatch.occurredAt,
          updated_at: fishCatch.occurredAt,
        })
        .onConflictDoUpdate({
          target: fishKinds.name,
          set: {
            // The catch emoji wins over the aquarium one; they differ for lanterns.
            emoji,
            rarity,
            updated_at: sql`excluded.updated_at`,
          },
          setWhere: sql`${fishKinds.emoji} is not ${emoji}
            or ${fishKinds.rarity} is not ${rarity}`,
        })
        .run();

      const result = tx
        .insert(fishCatches)
        .values({
          player_id: fishCatch.playerId,
          fish_id: findKindId(tx, fishCatch.name),
          count: 1,
          max_fur: fishCatch.fur,
          max_xp: fishCatch.xp,
          last_message_id: fishCatch.messageId,
          created_at: fishCatch.occurredAt,
          updated_at: fishCatch.occurredAt,
        })
        .onConflictDoUpdate({
          target: [fishCatches.player_id, fishCatches.fish_id],
          set: {
            count: sql`${fishCatches.count} + 1`,
            max_fur: keepMax(fishCatches.max_fur, 'max_fur'),
            max_xp: keepMax(fishCatches.max_xp, 'max_xp'),
            last_message_id: sql`excluded.last_message_id`,
            updated_at: sql`excluded.updated_at`,
          },
          setWhere: sql`${fishCatches.last_message_id} is not excluded.last_message_id`,
        })
        .run();

      return result.changes > 0;
    });
  }

  // A new kind always has one catch; the catch message usually wrote it first.
  recordNewKind(playerId: string, kind: FishKind, at: string): boolean {
    return this.db.transaction((tx): boolean => {
      tx.insert(fishKinds)
        .values({
          name: kind.name,
          emoji: kind.emoji,
          created_at: at,
          updated_at: at,
        })
        .onConflictDoNothing()
        .run();

      const result = tx
        .insert(fishCatches)
        .values({
          player_id: playerId,
          fish_id: findKindId(tx, kind.name),
          count: 1,
          created_at: at,
          updated_at: at,
        })
        .onConflictDoNothing()
        .run();

      return result.changes > 0;
    });
  }

  // Fills only what is missing; kinds nobody has caught yet are left alone.
  fillGroups(fish: readonly AquariumFish[], at: string): void {
    this.db.transaction((tx): void => {
      for (const kind of fish) {
        tx.update(fishKinds)
          .set({
            aquarium_group: sql`coalesce(${fishKinds.aquarium_group}, ${kind.group})`,
            emoji: sql`coalesce(${fishKinds.emoji}, ${kind.emoji})`,
            updated_at: at,
          })
          .where(
            and(
              eq(fishKinds.name, kind.name),
              or(isNull(fishKinds.aquarium_group), isNull(fishKinds.emoji)),
            ),
          )
          .run();
      }
    });
  }

  list(playerId: string): PlayerFishCatch[] {
    return this.db
      .select({
        ...getColumns(fishCatches),
        fish_name: fishKinds.name,
        emoji: fishKinds.emoji,
        aquarium_group: fishKinds.aquarium_group,
        rarity: fishKinds.rarity,
      })
      .from(fishCatches)
      .innerJoin(fishKinds, eq(fishKinds.id, fishCatches.fish_id))
      .where(eq(fishCatches.player_id, playerId))
      .orderBy(asc(fishKinds.name))
      .all();
  }
}
