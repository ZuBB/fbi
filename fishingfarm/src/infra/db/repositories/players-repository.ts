import { and, asc, eq, ne } from 'drizzle-orm';

import {
  normalizeLogin,
  toPlayerId,
} from '../../../shared/utils/twitch-login.js';
import type { AppDatabase } from '../client.js';
import { players, type PlayerRow } from '../schema.js';

export type PlayerId = string;

export type Player = {
  id: PlayerId;
  login: string;
  twitchUserId: string;
  isMain: boolean;
  enabled: boolean;
};

export type PlayerRegistration = {
  login: string;
  twitchUserId: string;
  isMain?: boolean;
};

const toPlayer = (row: PlayerRow): Player => ({
  id: row.id,
  login: normalizeLogin(row.id),
  twitchUserId: row.twitch_user_id,
  isMain: row.is_main === 1,
  enabled: row.enabled === 1,
});

export class PlayersRepository {
  constructor(private readonly db: AppDatabase) {}

  // Adds or updates a player. The first player, or one registered as main,
  // becomes the main player.
  ensure(registration: PlayerRegistration): Player {
    const id = toPlayerId(registration.login);
    return this.db.transaction((tx): Player => {
      const hasMain =
        tx
          .select({ id: players.id })
          .from(players)
          .where(and(eq(players.is_main, 1), ne(players.id, id)))
          .get() !== undefined;
      const isMain = registration.isMain === true || !hasMain;
      if (isMain) {
        tx.update(players).set({ is_main: 0 }).where(ne(players.id, id)).run();
      }
      const row = tx
        .insert(players)
        .values({
          id,
          twitch_login: normalizeLogin(registration.login),
          twitch_user_id: registration.twitchUserId,
          is_main: isMain ? 1 : 0,
        })
        .onConflictDoUpdate({
          target: players.id,
          set: {
            twitch_user_id: registration.twitchUserId,
            ...(isMain ? { is_main: 1 } : {}),
          },
        })
        .returning()
        .get();
      return toPlayer(row);
    });
  }

  list(): Player[] {
    return this.db
      .select()
      .from(players)
      .orderBy(asc(players.created_at), asc(players.id))
      .all()
      .map(toPlayer);
  }

  listEnabled(): Player[] {
    return this.list().filter((player): boolean => player.enabled);
  }

  findMain(): Player | null {
    const row = this.db
      .select()
      .from(players)
      .where(eq(players.is_main, 1))
      .get();
    return row ? toPlayer(row) : null;
  }

  findById(id: PlayerId): Player | null {
    const row = this.db.select().from(players).where(eq(players.id, id)).get();
    return row ? toPlayer(row) : null;
  }

  // Accepts a login with or without `@`, as game messages and tags use both.
  findByLogin(login: string | null): Player | null {
    return login ? this.findById(toPlayerId(login)) : null;
  }

  setEnabled(id: PlayerId, enabled: boolean): boolean {
    return (
      this.db
        .update(players)
        .set({ enabled: enabled ? 1 : 0 })
        .where(eq(players.id, id))
        .run().changes > 0
    );
  }
}
