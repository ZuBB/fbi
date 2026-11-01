import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../shared/constants/time.js';
import {
  LOCATION_DURATION_HOURS,
  type LocationBuff,
} from '../../../shared/protocol/location-buffs.js';
import type { ActiveSpot } from '../../world/world.types.js';

const NEAR_EXPIRY_MINUTES = 10;
const COOLDOWN_SCORE_WEIGHT = 1;
const RARENESS_SCORE_WEIGHT = 0.6;
const MONEY_SCORE_WEIGHT = 0.2;

const COOLDOWN_VALUE = 'cooldown';
const NONE_VALUE = 'none';
const NO_LOCATION_HISTORY_VALUE = 'no-location-history';
const LEFT_VALUE = 'left';
const EXPIRED_VALUE = 'expired';
const PREVIOUS_LOCATION_EXPIRED_VALUE = 'previous-location-expired';
const CURRENT_LOCATION_NEAR_EXPIRY_VALUE = 'current-location-near-expiry';

const NEAR_EXPIRY_MS =
  NEAR_EXPIRY_MINUTES * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;
const WEIGHTS: Record<LocationBuff['type'], number> = {
  rareness: RARENESS_SCORE_WEIGHT,
  cooldown: COOLDOWN_SCORE_WEIGHT,
  money: MONEY_SCORE_WEIGHT,
};

export type LocationMovementReason =
  | 'no-location-history'
  | 'previous-location-expired'
  | 'current-location-near-expiry'
  | 'candidate-score'
  | 'candidate-score-too-low';

export type LocationMovementDecision = {
  shouldMove: boolean;
  reason: LocationMovementReason;
};

// Cooldown past the cap leaves fishing at its minimum, so it is worth nothing.
const scoreBuff = (buff: LocationBuff, cooldownCap: number): number => {
  if (buff.value <= 0) return 0;

  const value =
    buff.type === COOLDOWN_VALUE
      ? Math.min(buff.value, cooldownCap)
      : buff.value;
  return value * WEIGHTS[buff.type];
};

export const scoreLocationBuffs = (
  buffs: LocationBuff[],
  cooldownCap = Number.POSITIVE_INFINITY,
): number => {
  return buffs.reduce(
    (total, buff): number => total + scoreBuff(buff, cooldownCap),
    0,
  );
};

export const decideLocationMovement = (
  current: ActiveSpot,
  candidate: LocationBuff[],
  now = new Date(),
  cooldownCap = Number.POSITIVE_INFINITY,
): LocationMovementDecision => {
  if (current.kind === NONE_VALUE) {
    return { shouldMove: true, reason: NO_LOCATION_HISTORY_VALUE };
  }

  if (current.kind === LEFT_VALUE || current.kind === EXPIRED_VALUE) {
    return { shouldMove: true, reason: PREVIOUS_LOCATION_EXPIRED_VALUE };
  }

  const expiresAt =
    Date.parse(current.startedAt) +
    LOCATION_DURATION_HOURS *
      SECONDS_PER_MINUTE *
      SECONDS_PER_MINUTE *
      MILLISECONDS_PER_SECOND;
  if (expiresAt - now.getTime() <= NEAR_EXPIRY_MS) {
    return { shouldMove: true, reason: CURRENT_LOCATION_NEAR_EXPIRY_VALUE };
  }

  const shouldMove =
    scoreLocationBuffs(candidate, cooldownCap) >=
    scoreLocationBuffs(current.buffs, cooldownCap);
  const reason = shouldMove ? 'candidate-score' : 'candidate-score-too-low';
  return { shouldMove, reason };
};
