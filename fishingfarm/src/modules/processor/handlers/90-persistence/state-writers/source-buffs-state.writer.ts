import {
  BOAT_STATE,
  SOURCE_BUFFS_STATE_PREFIX,
  type SourceBuffsState,
} from '../../../../../shared/protocol/current-buffs.js';
import type { StateWriter } from './_state-writer.interface.js';

const TEMPORARY_VALUE = 'temporary';

export const sourceBuffsStateWriter: StateWriter = {
  name: 'source-buffs-state',
  async write({ data, statesRepository }) {
    const { addressee, meaning } = data.transformedEvent;
    if (!meaning) return false;
    if (meaning.objectType === BOAT_STATE) {
      if (!addressee) return false;
      await statesRepository.upsertPlayerState({
        changedAt: data.occuredAt,
        objectType: BOAT_STATE,
        player: addressee,
        state: JSON.stringify(meaning.state),
      });
      return true;
    }
    if (!meaning.objectType.startsWith(SOURCE_BUFFS_STATE_PREFIX)) return false;
    const state = meaning.state as SourceBuffsState;
    if (state.mode === TEMPORARY_VALUE) {
      await statesRepository.insertState({
        changedAt: data.occuredAt,
        validTill: state.validTill,
        objectType: meaning.objectType,
        player: null,
        state: JSON.stringify(state),
      });
      return true;
    }
    if (!addressee) return false;
    await statesRepository.upsertPlayerState({
      changedAt: data.occuredAt,
      objectType: meaning.objectType,
      player: addressee,
      state: JSON.stringify(state),
    });
    return true;
  },
};
