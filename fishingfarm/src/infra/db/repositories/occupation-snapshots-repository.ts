import { and, asc, eq } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import {
  occupationSnapshots,
  type OccupationName,
  type OccupationSnapshotRow,
  type OccupationType,
} from '../schema.js';

export type UpsertOccupationSnapshot = {
  player: string;
  type: OccupationType;
  occupationName: OccupationName;
  startedAt: string | null;
  finishingAt: string | null;
};

export class OccupationSnapshotsRepository {
  constructor(private readonly db: AppDatabase) {}

  upsert(row: UpsertOccupationSnapshot): void {
    const values = {
      player: row.player,
      type: row.type,
      occupation_name: row.occupationName,
      started_at: row.startedAt,
      finishing_at: row.finishingAt,
    };
    this.db
      .insert(occupationSnapshots)
      .values(values)
      .onConflictDoUpdate({
        target: [occupationSnapshots.player, occupationSnapshots.type],
        set: values,
      })
      .run();
  }

  deleteMatching(
    player: string,
    type: OccupationType,
    occupationName: OccupationName,
  ): void {
    this.db
      .delete(occupationSnapshots)
      .where(
        and(
          eq(occupationSnapshots.player, player),
          eq(occupationSnapshots.type, type),
          eq(occupationSnapshots.occupation_name, occupationName),
        ),
      )
      .run();
  }

  findAll(): OccupationSnapshotRow[] {
    return this.db
      .select()
      .from(occupationSnapshots)
      .orderBy(asc(occupationSnapshots.player), asc(occupationSnapshots.type))
      .all();
  }
}
