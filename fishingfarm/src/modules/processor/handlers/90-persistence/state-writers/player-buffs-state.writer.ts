import {
  PLAYER_BUFFS_STATE,
  type PlayerBuffsState,
} from '../../../../../shared/protocol/current-buffs.js';
import type { StateWriter } from './_state-writer.interface.js';

export const playerBuffsStateWriter: StateWriter = {
  name: 'player-buffs-state',
  async write({ data, statesRepository }) {
    const { addressee, meaning } = data.transformedEvent;
    if (meaning?.objectType !== PLAYER_BUFFS_STATE || !addressee) return false;
    const state = meaning.state as PlayerBuffsState;
    await statesRepository.upsertPlayerState({
      changedAt: data.occuredAt,
      objectType: PLAYER_BUFFS_STATE,
      player: addressee,
      state: JSON.stringify(state),
    });
    return true;
  },
};
