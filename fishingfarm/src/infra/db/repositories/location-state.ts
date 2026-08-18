import type { LocationBuff } from '../../../shared/protocol/location-buffs.js';

export type LocationState =
  | { kind: 'none'; buffs: LocationBuff[] }
  | {
      kind: 'expired';
      startedAt: string;
      buffs: LocationBuff[];
    }
  | {
      kind: 'left';
      startedAt: string;
      buffs: LocationBuff[];
    }
  | {
      kind: 'active';
      startedAt: string;
      buffs: LocationBuff[];
    };
