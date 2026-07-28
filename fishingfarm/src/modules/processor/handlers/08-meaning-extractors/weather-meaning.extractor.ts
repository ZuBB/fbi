import { MINUTES_PER_HOUR } from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import type { WeatherBuffType, WeatherCondition, WeatherMeaningState } from '../../../../shared/protocol/weather.js';

// 🌤️ Погода: ☁️ Хмарно | +10% улов | -19% прокляття | ⏱️ закінчиться через 6хв
// 🌤️ Погода: ❄️ Сніг | -9% улов | +30% рідкісні | -30% прокляття | ⏱️ закінчиться через 51хв

const EFFECTS_MAP: Record<string, WeatherBuffType> = {
  'улов': 'chance-to-catch',
  'рідкісні': 'rareness',
  'прокляття': 'curse',
};

const CONDITIONS_MAP: Record<string, WeatherCondition> = {
  'Ясно': 'clear',
  'Дощ': 'rain',
  'Хмарно': 'cloudy',
  'Туман': 'fog',
  'Сніг': 'snow',
  'Шторм': 'storm',
};
const MINIMUM_WEATHER_PARTS = 2;

const parseDurationMinutes = (value: string | undefined): number => {
  if (!value) {
    return 0;
  }

  const hours = value.match(/(\d+)г/u)?.[1];
  const minutes = value.match(/(\d+)хв/u)?.[1];

  return Number(hours ?? 0) * MINUTES_PER_HOUR + Number(minutes ?? 0);
};

export const extractWeatherMeaning = (message: string): StateMeaning | null => {
  const weatherDescription = message.split(': ')[1];

  if (!weatherDescription) {
    return null;
  }

  const parts = weatherDescription.split(' | ');
  if (parts.length < MINIMUM_WEATHER_PARTS) return null;

  const weatherBriefly = parts[0].split(/\s+/u).slice(1).join(' ');
  const condition = CONDITIONS_MAP[weatherBriefly];
  const duration = parseDurationMinutes(parts.at(-1));
  if (!condition || duration <= 0) return null;

  const effects: WeatherMeaningState['effects'] = {};
  for (const part of parts.slice(1, -1)) {
    const match = part.match(/^([+-]?\d+)%\s+(.+)$/u);
    if (!match) return null;
    const effectType = EFFECTS_MAP[match[2]];
    if (!effectType) return null;
    effects[effectType] = Number(match[1]);
  }

  const state: WeatherMeaningState = {
    condition,
    weatherBriefly,
    duration,
    effects,
  };

  return {
    objectType: BotsMessageType.WEATHER,
    state,
  };
};
