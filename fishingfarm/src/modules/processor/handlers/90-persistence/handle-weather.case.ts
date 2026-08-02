import type { WeatherRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { WeatherMeaningState } from '../../../../shared/protocol/weather.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const HANDLE_WEATHER_VALUE = 'handle-weather';

export const createHandleWeatherHandler = (
  weatherRepository: WeatherRepository,
): MessageHandler => ({
  name: HANDLE_WEATHER_VALUE,
  handle(data): MessageHandlerResult {
    const meaning = data.transformedEvent.meaning;
    if (meaning?.objectType === BotsMessageType.WEATHER) {
      weatherRepository.record(
        data.occuredAt,
        meaning.state as WeatherMeaningState,
      );
    }

    return data;
  },
});
