import {
  PlayersRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';

// True when a game message is addressed to the player(s) the check covers.
export type PlayerCheck = (addressee: string | null) => boolean;

export const createOwnPlayerCheck = (db: AppDatabase): PlayerCheck => {
  const players = new PlayersRepository(db);
  return (addressee): boolean => players.findByLogin(addressee) !== null;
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
