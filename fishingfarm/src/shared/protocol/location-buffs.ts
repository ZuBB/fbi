export const LOCATION_BUFF_SOURCE = 'location' as const;
export const LOCATION_DURATION_HOURS = 2;
export const LOCATION_SCOUT_CANDIDATE_STATE =
  'location-scout-candidate' as const;
export const SCOUT_CANDIDATE_TTL_MINUTES = 3;

export type LocationBuffType = 'rareness' | 'cooldown' | 'money';

export type LocationBuff = {
  type: LocationBuffType;
  value: number;
};

export type LocationBuffMeaningState = {
  spotName: string;
  spotEmoji: string | null;
  buffs: LocationBuff[];
  seed: string | null;
};

export type LocationScoutCandidateState = LocationBuffMeaningState & {
  handledAt: string | null;
  observedAt: string;
  relocationQueuedAt: string | null;
};

export const isLocationScoutCandidateState = (
  value: unknown,
): value is LocationScoutCandidateState => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LocationScoutCandidateState>;

  return (
    typeof candidate.spotName === 'string' &&
    Array.isArray(candidate.buffs) &&
    (candidate.handledAt === null || typeof candidate.handledAt === 'string') &&
    typeof candidate.observedAt === 'string' &&
    (candidate.relocationQueuedAt === null ||
      typeof candidate.relocationQueuedAt === 'string')
  );
};
