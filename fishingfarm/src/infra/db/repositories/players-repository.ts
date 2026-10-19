import { asc, eq } from 'drizzle-orm';

import { normalizeLogin } from '../../../shared/utils/twitch-login.js';
import type { AppDatabase } from '../client.js';
import { players } from '../schema.js';

export type PlayerId = string;

export type Player = {
  id: PlayerId;
  login: string;
};

const toPlayer = (row: typeof players.$inferSelect): Player => ({
  id: row.id,
  login: row.twitch_login,
});

export class PlayersRepository {
  constructor(private readonly db: AppDatabase) {}

  ensure(player: Player): Player {
    const login = normalizeLogin(player.login);

    this.db
      .insert(players)
      .values({ id: player.id, twitch_login: login })
      .onConflictDoUpdate({
        target: players.id,
        set: { twitch_login: login },
      })
      .run();

    return { id: player.id, login };
  }

  list(): Player[] {
    return this.db
      .select()
      .from(players)
      .orderBy(asc(players.id))
      .all()
      .map(toPlayer);
  }

  findByLogin(login: string | null): Player | null {
    if (!login) {
      return null;
    }

    const row = this.db
      .select()
      .from(players)
      .where(eq(players.twitch_login, normalizeLogin(login)))
      .get();

    return row ? toPlayer(row) : null;
  }
}
