export const SHORE_POSITION = 'shore' as const;
export const WATER_POSITION = 'water' as const;
export const UNKNOWN_POSITION = 'unknown' as const;

export type PlayerWaterPosition =
  | typeof UNKNOWN_POSITION
  | typeof SHORE_POSITION
  | typeof WATER_POSITION;
