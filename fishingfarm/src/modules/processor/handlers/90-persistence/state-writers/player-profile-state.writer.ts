import { PLAYER_PROFILE_STATE } from '../../../../../shared/protocol/current-buffs.js';
import type { StateWriter } from './_state-writer.interface.js';

export const profileStateWriter: StateWriter = {
  name: 'profile-state',
  async write({ data, statesRepository }) {
    const { addressee, meaning } = data.transformedEvent;
    if (meaning?.objectType !== PLAYER_PROFILE_STATE || !addressee)
      return false;
    await statesRepository.upsertPlayerState({
      changedAt: data.occuredAt,
      objectType: PLAYER_PROFILE_STATE,
      player: addressee,
      state: JSON.stringify(meaning.state),
    });
    return true;
  },
};
