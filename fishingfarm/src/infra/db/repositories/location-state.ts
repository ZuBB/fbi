import type { LocationBuff } from '../../../shared/protocol/location-buffs.js';

export type LocationState =
  | { kind: 'none'; buffs: LocationBuff[] }
  | { kind: 'ended'; buffs: LocationBuff[] }
  | {
      kind: 'expired';
      arrivedAt: string;
      expiresAt: string;
      buffs: LocationBuff[];
    }
  | {
      kind: 'active';
      arrivedAt: string;
      expiresAt: string;
      buffs: LocationBuff[];
    };
