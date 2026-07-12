export const LOCATION_BUFF_SOURCE = 'location' as const;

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
