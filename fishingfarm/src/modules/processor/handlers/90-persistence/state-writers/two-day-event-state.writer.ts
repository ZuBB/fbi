import {
  TWO_DAY_EVENT_STATE,
  type TwoDayEventState,
} from '../../../../../shared/protocol/current-buffs.js';
import type { StateWriter } from './_state-writer.interface.js';

export const twoDayEventStateWriter: StateWriter = {
  name: 'two-day-event-state',
  async write({ data, statesRepository }) {
    const { meaning } = data.transformedEvent;
    if (meaning?.objectType !== TWO_DAY_EVENT_STATE) return false;
    const state = meaning.state as TwoDayEventState;
    await statesRepository.insertState({
      changedAt: data.occuredAt,
      validTill: state.validTill,
      objectType: TWO_DAY_EVENT_STATE,
      player: null,
      state: JSON.stringify(state),
    });
    return true;
  },
};
