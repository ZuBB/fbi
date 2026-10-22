import {
  PlayersRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';

// The ID of our player a game message is addressed to, if any.
export type PlayerLookup = (addressee: string | null) => string | null;

// True when a game message is addressed to the player the check covers.
export type PlayerCheck = (addressee: string | null) => boolean;

export const createOwnPlayerLookup = (db: AppDatabase): PlayerLookup => {
  const players = new PlayersRepository(db);
  return (addressee): string | null =>
    players.findByLogin(addressee)?.id ?? null;
};

// Location buffs are tracked for the main player only until they become
// per-player state.
export const createMainPlayerCheck = (db: AppDatabase): PlayerCheck => {
  const players = new PlayersRepository(db);
  return (addressee): boolean => {
    const main = players.findMain();
    return main !== null && players.findByLogin(addressee)?.id === main.id;
  };
};
