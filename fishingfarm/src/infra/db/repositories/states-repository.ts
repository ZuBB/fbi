import { asc, desc, gt, isNull, or, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { states, type NewStateRow, type StatesTable } from '../schema.js';

type PlayerStateRow = NewStateRow & {
  player: string;
};

export class StatesRepository {
  constructor(private readonly db: AppDatabase) {}

  async insertState(row: NewStateRow): Promise<void> {
    await this.db.insert(states).values({
      changed_at: row.changedAt,
      valid_till: row.validTill ?? null,
      object_type: row.objectType,
      player: row.player ?? null,
      state: row.state,
    });
  }

  async upsertPlayerState(row: PlayerStateRow): Promise<void> {
    await this.db
      .insert(states)
      .values({
        changed_at: row.changedAt,
        valid_till: row.validTill ?? null,
        object_type: row.objectType,
        player: row.player,
        state: row.state,
      })
      .onConflictDoUpdate({
        target: [states.object_type, states.player],
        targetWhere: sql`${states.player} IS NOT NULL`,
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
      .from(states)
      .where(or(isNull(states.valid_till), gt(states.valid_till, now)))
      .orderBy(
        asc(states.object_type),
        asc(states.player),
        desc(states.changed_at),
      );

    return rows satisfies StatesTable[];
  }
}
