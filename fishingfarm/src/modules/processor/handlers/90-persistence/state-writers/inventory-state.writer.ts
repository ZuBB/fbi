import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { StateWriter } from './_state-writer.interface.js';

export const inventoryStateWriter: StateWriter = {
  name: 'inventory-state',
  async write({ data, statesRepository }) {
    const { addressee, meaning } = data.transformedEvent;

    if (meaning?.objectType !== BotsMessageType.INVENTORY || !addressee) {
      return false;
    }

    await statesRepository.upsertPlayerState({
      changedAt: data.occuredAt,
      objectType: meaning.objectType,
      player: addressee,
      state: JSON.stringify(meaning.state),
    });

    return true;
  },
};
