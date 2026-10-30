import {
  PlayersRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';

// The ID of our player a game message is addressed to, if any.
export type PlayerLookup = (addressee: string | null) => string | null;

export const createOwnPlayerLookup = (db: AppDatabase): PlayerLookup => {
  const players = new PlayersRepository(db);
  return (addressee): string | null =>
    players.findByLogin(addressee)?.id ?? null;
};
