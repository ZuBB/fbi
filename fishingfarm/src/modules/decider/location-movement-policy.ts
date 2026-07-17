import type { LocationBuff } from '../../shared/protocol/location-buffs.js';
import type { LocationState } from '../../infra/db/repositories/buffs-repository.js';

const NEAR_EXPIRY_MS = 10 * 60 * 1000;
const WEIGHTS: Record<LocationBuff['type'], number> = {
  rareness: 1,
  cooldown: 0.6,
  money: 0.2,
};

export type LocationMovementReason =
  | 'no-location-history'
  | 'previous-location-expired'
  | 'current-location-near-expiry'
  | 'candidate-score'
  | 'candidate-score-too-low';

export type LocationMovementDecision = { shouldMove: boolean; reason: LocationMovementReason };

export const scoreLocationBuffs = (buffs: LocationBuff[]): number => {
  return buffs.reduce(
    (total, buff): number => total + (buff.value > 0 ? buff.value * WEIGHTS[buff.type] : 0),
    0
  );
};

export const decideLocationMovement = (
  current: LocationState,
  candidate: LocationBuff[],
  now = new Date(),
): LocationMovementDecision => {
  if (current.kind === 'none') {
    return { shouldMove: true, reason: 'no-location-history' };
  }

  if (current.kind === 'ended' || current.kind === 'expired') {
    return { shouldMove: true, reason: 'previous-location-expired' };
  }

  if (Date.parse(current.expiresAt) - now.getTime() <= NEAR_EXPIRY_MS) {
    return { shouldMove: true, reason: 'current-location-near-expiry' };
  }

  const shouldMove = scoreLocationBuffs(candidate) >= scoreLocationBuffs(current.buffs);
  const reason = shouldMove ? 'candidate-score' : 'candidate-score-too-low';
  return { shouldMove, reason };
};
