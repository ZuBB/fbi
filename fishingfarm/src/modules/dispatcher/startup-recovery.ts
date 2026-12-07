import type { AppDatabase } from '../../infra/db/index.js';
import type { CommandSlot } from '../command-slot/command-slot.js';
import { StartupState, type Lifecycle } from './lifecycle.js';

type StartupRecovery = {
  db: AppDatabase;
  lifecycle: Lifecycle;
  now: Date;
  playerId: string;
  slot: CommandSlot;
};

const IMMEDIATE_TRANSACTION = 'immediate';

// A startup caught by a game outage has failed, or is waiting for a reply that
// will never come; either would block the player until a restart. Returns
// whether there was one to run again.
export const recoverStartup = ({
  db,
  lifecycle,
  now,
  playerId,
  slot,
}: StartupRecovery): boolean => {
  if (lifecycle.startupState() === StartupState.Completed) {
    return false;
  }

  return db.transaction(
    (): boolean => {
      slot.abandon(playerId, now);
      lifecycle.retryStartup(now);
      return true;
    },
    { behavior: IMMEDIATE_TRANSACTION },
  );
};
