import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';

// 🌤️ Погода: ☁️ Хмарно | +10% улов | -19% прокляття | ⏱️ закінчиться через 6хв
// 🌤️ Погода: ❄️ Сніг | -9% улов | +30% рідкісні | -30% прокляття | ⏱️ закінчиться через 51хв

const EFFECTS_MAP: Record<string, string> = {
  'улов': 'chance-to-catch',
  'рідкісні': 'rare',
  'прокляття': 'curse',
}

const parseDurationMinutes = (value: string | undefined) => {
  if (!value) {
    return 0;
  }

  const hours = value.match(/(\d+)г/u)?.[1];
  const minutes = value.match(/(\d+)хв/u)?.[1];

  return Number(hours ?? 0) * 60 + Number(minutes ?? 0);
};

export const extractWeatherMeaning = (message: string): StateMeaning | null => {
  const weatherDescription = message.split(': ')[1];

  if (!weatherDescription) {
    return null;
  }

  const parts = weatherDescription.split(' | ');
  const weartherBriefly = parts[0].split(' ')[1];
  const duration = parseDurationMinutes(parts.at(-1));
  const effects = parts.slice(1, -1).map(part => {
    const [strValue, effect] = part.split(' ');
    const value = parseInt(strValue.replace('%', ''), 10);
    const effectType = EFFECTS_MAP[effect];
    return [effectType, value];
  });

  const state = {
    weartherBriefly,
    duration,
    effects: Object.fromEntries(effects),
  };

  return {
    objectType: BotsMessageType.WEATHER,
    state,
  };
};
