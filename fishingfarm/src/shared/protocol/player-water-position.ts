import { BotsMessageType } from './bots-message-type.js';

export const PLAYER_WATER_POSITION_STATE = 'player-water-position' as const;
export const SHORE_POSITION = 'shore' as const;
export const WATER_POSITION = 'water' as const;
export const UNKNOWN_POSITION = 'unknown' as const;
export const WATER_RECOVERY_SERIES_ID = 'water-recovery' as const;

export type PlayerWaterPosition =
  | typeof UNKNOWN_POSITION
  | typeof SHORE_POSITION
  | typeof WATER_POSITION;

export type PlayerWaterPositionState = {
  position: PlayerWaterPosition;
  observedAt: string;
  evidence: BotsMessageType;
};

const SHORE_EVIDENCE = new Set<BotsMessageType>([
  BotsMessageType.PUSHED_TO_SHORE,
  BotsMessageType.RETURN_FROM_FISHING,
  BotsMessageType.END_FISHING,
  BotsMessageType.ACTION_REQUIRES_SAILING,
]);

const WATER_EVIDENCE = new Set<BotsMessageType>([
  BotsMessageType.BOAT_LEFT_MARINA,
  BotsMessageType.ALREADY_ON_WATER,
]);

export const positionFromEvidence = (
  evidence: BotsMessageType,
): Exclude<PlayerWaterPosition, 'unknown'> | null => {
  if (SHORE_EVIDENCE.has(evidence)) return SHORE_POSITION;
  if (WATER_EVIDENCE.has(evidence)) return WATER_POSITION;
  return null;
};

export const parsePlayerWaterPositionState = (
  value: string,
): PlayerWaterPositionState | null => {
  try {
    const parsed = JSON.parse(value) as Partial<PlayerWaterPositionState>;
    return (parsed.position === SHORE_POSITION ||
      parsed.position === WATER_POSITION) &&
      typeof parsed.observedAt === 'string' &&
      typeof parsed.evidence === 'string'
      ? (parsed as PlayerWaterPositionState)
      : null;
  } catch {
    return null;
  }
};
