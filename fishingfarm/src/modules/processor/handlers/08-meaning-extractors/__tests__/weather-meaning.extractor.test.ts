import { describe, expect, test } from 'bun:test';

import { extractWeatherMeaning } from '../weather-meaning.extractor.js';

describe('extractWeatherMeaning', () => {
  test.each([
    ['Погода: ☀️ Ясно | ⏱️ зміна через 1г 0хв', 'clear', {}],
    [
      'Погода: 🌧️ Дощ | +30% улов | +19% рідкісні | ⏱️ закінчиться через 59хв',
      'rain',
      { 'chance-to-catch': 30, rareness: 19 },
    ],
    [
      'Погода: ☁️ Хмарно | +10% улов | -19% прокляття | ⏱️ закінчиться через 1г 0хв',
      'cloudy',
      { 'chance-to-catch': 10, curse: -19 },
    ],
    [
      'Погода: 🌫️ Туман | +80% рідкісні | -50% прокляття | ⏱️ закінчиться через 51хв',
      'fog',
      { rareness: 80, curse: -50 },
    ],
    [
      'Погода: ❄️ Сніг | -9% улов | +30% рідкісні | -30% прокляття | ⏱️ закінчиться через 51хв',
      'snow',
      { 'chance-to-catch': -9, rareness: 30, curse: -30 },
    ],
    [
      'Погода: ⛈️ Шторм | 0% улов | +50% рідкісні | +100% прокляття | ⏱️ закінчиться через 1г 0хв',
      'storm',
      { 'chance-to-catch': 0, rareness: 50, curse: 100 },
    ],
  ])(
    'normalizes weather conditions and effects',
    (message, condition, effects) => {
      expect(extractWeatherMeaning(message)?.state).toMatchObject({
        condition,
        effects,
      });
    },
  );

  test('rejects unknown and malformed effects', () => {
    expect(
      extractWeatherMeaning(
        'Погода: 🌧️ Дощ | +10% невідоме | ⏱️ закінчиться через 59хв',
      ),
    ).toBeNull();
    expect(
      extractWeatherMeaning(
        'Погода: 🌧️ Дощ | щось | ⏱️ закінчиться через 59хв',
      ),
    ).toBeNull();
  });
});
