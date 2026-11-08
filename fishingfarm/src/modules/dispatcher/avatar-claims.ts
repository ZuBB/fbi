import { DrillKind } from '../drills/drill.js';
import { findDrill } from '../drills/registry.js';
import type { PlayerWorld } from '../world/world.types.js';
import { arbitrationOrder, pausedByClaimant } from './arbitration.js';
import { claimsAvatar } from './run-steps.js';
import { RunStatus, type Run } from './run.types.js';

export type ClaimedOrder = {
  order: Run[];
  claimant: Run | null;
  // Blocking runs the claimant keeps waiting.
  paused: Run[];
};

// HACK(sea-boss): the first running background run that claims the avatar
// goes first and keeps blocking runs waiting; see Drill.claimsAvatar.
export const orderWithClaims = (
  runs: Run[],
  world: PlayerWorld,
  now: Date,
): ClaimedOrder => {
  const claimant =
    runs.find((run): boolean => {
      const drill = findDrill(run.drillId);

      return (
        run.kind === DrillKind.Nonblocking &&
        run.status === RunStatus.Running &&
        drill !== null &&
        claimsAvatar(run, drill, world, now)
      );
    }) ?? null;

  return {
    order: arbitrationOrder(runs, claimant),
    claimant,
    paused: pausedByClaimant(runs, claimant),
  };
};
