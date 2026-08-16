import { asc, desc, gt, isNull, or, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { inventory, type NewStateRow, type StatesTable } from '../schema.js';

type PlayerStateRow = NewStateRow & {
  player: string;
};

export class StatesRepository {
  constructor(private readonly db: AppDatabase) {}

  async insertState(row: NewStateRow): Promise<void> {
    await this.db.insert(inventory).values({
      changed_at: row.changedAt,
      valid_till: row.validTill ?? null,
      object_type: row.objectType,
      player: row.player ?? null,
      state: row.state,
    });
  }

  async upsertPlayerState(row: PlayerStateRow): Promise<void> {
    await this.db
      .insert(inventory)
      .values({
        changed_at: row.changedAt,
        valid_till: row.validTill ?? null,
        object_type: row.objectType,
        player: row.player,
        state: row.state,
      })
      .onConflictDoUpdate({
        target: [inventory.object_type, inventory.player],
        targetWhere: sql`${inventory.player} IS NOT NULL`,
        set: {
          changed_at: sql`excluded.changed_at`,
          valid_till: sql`excluded.valid_till`,
          state: sql`excluded.state`,
        },
      });
  }

  async findCurrentStates(now = new Date().toISOString()): Promise<
    {
      changed_at: string;
      valid_till: string | null;
      object_type: string;
      player: string | null;
      state: string;
    }[]
  > {
    const rows = await this.db
      .select()
      .from(inventory)
      .where(or(isNull(inventory.valid_till), gt(inventory.valid_till, now)))
      .orderBy(
        asc(inventory.object_type),
        asc(inventory.player),
        desc(inventory.changed_at),
      );

    return rows satisfies StatesTable[];
  }
}
