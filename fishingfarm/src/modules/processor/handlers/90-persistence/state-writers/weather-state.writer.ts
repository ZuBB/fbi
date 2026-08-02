import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { StateWriter } from './_state-writer.interface.js';

type WeatherState = {
  duration?: unknown;
};

const getValidTill = (changedAt: string, state: WeatherState): string => {
  const durationMinutes =
    typeof state.duration === 'number' ? state.duration : 0;

  return new Date(
    new Date(changedAt).getTime() +
      durationMinutes * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
  ).toISOString();
};

export const weatherStateWriter: StateWriter = {
  name: 'weather-state',
  async write({ data, statesRepository }): Promise<boolean> {
    const { meaning } = data.transformedEvent;

    if (meaning?.objectType !== BotsMessageType.WEATHER) {
      return false;
    }

    await statesRepository.insertState({
      changedAt: data.occuredAt,
      validTill: getValidTill(data.occuredAt, meaning.state),
      objectType: meaning.objectType,
      player: null,
      state: JSON.stringify(meaning.state),
    });

    return true;
  },
};
