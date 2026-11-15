import { DrillKind } from '../drills/drill.js';
import { findDrill } from '../drills/registry.js';
import type { PlayerWorld } from '../world/world.types.js';
import {
  arbitrationOrder,
  firstClaimant,
  pausedByClaimant,
} from './arbitration.js';
import { claimsAvatar } from './run-steps.js';
import { RunStatus, type Run } from './run.types.js';

export type ClaimedOrder = {
  order: Run[];
  claimant: Run | null;
  // Blocking runs the claimant keeps waiting.
  paused: Run[];
};

// A running background run that claims the avatar goes first and keeps
// blocking runs waiting; see Drill.claimsAvatar. Of several, the one
// arbitration ranks first wins, and the next takes over once it lets go.
export const orderWithClaims = (
  runs: Run[],
  world: PlayerWorld,
  now: Date,
): ClaimedOrder => {
  const claimant = firstClaimant(
    runs.filter((run): boolean => {
      const drill = findDrill(run.drillId);

      return (
        run.kind === DrillKind.Nonblocking &&
        run.status === RunStatus.Running &&
        drill !== null &&
        claimsAvatar(run, drill, world, now)
      );
    }),
  );

  return {
    order: arbitrationOrder(runs, claimant),
    claimant,
    paused: pausedByClaimant(runs, claimant),
  };
};
