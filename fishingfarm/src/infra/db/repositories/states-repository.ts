import type { Database } from 'bun:sqlite';

import type { NewStateRow } from '../schema.js';

type PlayerStateRow = NewStateRow & {
  player: string;
};

type NewStateRowBindings = {
  changed_at: string;
  valid_till: string | null;
  object_type: string;
  player: string | null;
  state: string;
};

export class StatesRepository {
  constructor(private readonly db: Database) {}

  async insertState(row: NewStateRow) {
    this.db
      .query<never, NewStateRowBindings>(`
        INSERT INTO states (
          changed_at,
          valid_till,
          object_type,
          player,
          state
        )
        VALUES (
          $changed_at,
          $valid_till,
          $object_type,
          $player,
          $state
        )
      `)
      .run({
        changed_at: row.changedAt,
        valid_till: row.validTill ?? null,
        object_type: row.objectType,
        player: row.player ?? null,
        state: row.state,
      });
  }

  async upsertPlayerState(row: PlayerStateRow) {
    this.db
      .query<never, NewStateRowBindings>(`
        INSERT INTO states (
          changed_at,
          valid_till,
          object_type,
          player,
          state
        )
        VALUES (
          $changed_at,
          $valid_till,
          $object_type,
          $player,
          $state
        )
        ON CONFLICT(object_type, player) WHERE player IS NOT NULL
        DO UPDATE SET
          changed_at = excluded.changed_at,
          valid_till = excluded.valid_till,
          state = excluded.state
      `)
      .run({
        changed_at: row.changedAt,
        valid_till: row.validTill ?? null,
        object_type: row.objectType,
        player: row.player,
        state: row.state,
      });
  }
}
