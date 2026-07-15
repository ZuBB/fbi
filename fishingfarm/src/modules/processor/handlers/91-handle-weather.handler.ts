import type { WeatherRepository } from '../../../infra/db/index.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { WeatherMeaningState } from '../../../shared/protocol/weather.js';
import type { MessageHandler } from './_handler.interface.js';

export const createHandleWeatherHandler = (weatherRepository: WeatherRepository): MessageHandler => ({
  name: 'handle-weather',
  handle(data) {
    const meaning = data.transformedEvent.meaning;
    if (meaning?.objectType === BotsMessageType.WEATHER) {
      weatherRepository.record(data.occuredAt, meaning.state as WeatherMeaningState);
    }
    return data;
  },
});
