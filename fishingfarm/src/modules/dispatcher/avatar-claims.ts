import { DrillKind } from '../drills/drill.js';
import { findDrill } from '../drills/registry.js';
import type { PlayerWorld } from '../world/world.types.js';
import { arbitrationOrder, pausedByClaimant } from './arbitration.js';
import { claimsAvatar, outranksClaims } from './run-steps.js';
import { RunStatus, type Run } from './run.types.js';

export type ClaimedOrder = {
  order: Run[];
  claimant: Run | null;
  // Blocking runs the claimant keeps waiting.
  paused: Run[];
  // Runs that may claim but do not now, so they are not asked.
  idle: Run[];
};

const running =
  (kind: DrillKind) =>
  (run: Run): boolean =>
    run.kind === kind && run.status === RunStatus.Running;

const holds = (
  run: Run,
  check: typeof claimsAvatar,
  world: PlayerWorld,
  now: Date,
): boolean => {
  const drill = findDrill(run.drillId);

  return drill !== null && check(run, drill, world, now);
};

// HACK(sea-boss): the first running background run that claims the avatar
// goes first and keeps blocking runs waiting; see Drill.claimsAvatar. A drill
// that may claim is asked only while its claim holds, and a running blocking
// drill that outranks claims keeps every claim off.
export const orderWithClaims = (
  runs: Run[],
  world: PlayerWorld,
  now: Date,
): ClaimedOrder => {
  const outranked = runs
    .filter(running(DrillKind.Blocking))
    .some((run): boolean => holds(run, outranksClaims, world, now));
  const claimant = outranked
    ? null
    : (runs
        .filter(running(DrillKind.Nonblocking))
        .find((run): boolean => holds(run, claimsAvatar, world, now)) ?? null);
  const idle = runs.filter(
    (run): boolean =>
      run !== claimant && findDrill(run.drillId)?.claimsAvatar !== undefined,
  );
  const asked = runs.filter((run): boolean => !idle.includes(run));

  return {
    order: arbitrationOrder(asked, claimant),
    claimant,
    paused: pausedByClaimant(asked, claimant),
    idle,
  };
};
