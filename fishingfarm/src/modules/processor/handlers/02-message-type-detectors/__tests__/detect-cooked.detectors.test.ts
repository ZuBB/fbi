import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectCookMealDetector } from '../detect-cook-meal.detector.js';
import { detectCookPotionDetector } from '../detect-cook-potion.detector.js';
import { detectMealCookedDetector } from '../detect-meal-cooked.detector.js';
import { detectPotionCookedDetector } from '../detect-potion-cooked.detector.js';

// These are the message bodies after the processor strips the leading marker and addressee.
const COOKED_POTION_MESSAGE =
  'зварив Зілля удачі! +15% рідкість на 5г (3/4 бафів) 🎉';
const COOKED_MEAL_MESSAGE =
  'зварив Грибна юшка! +12% рідкість на 4г (4/4 бафів) 🎉';

describe('cook command detectors', () => {
  test.each([
    [detectCookMealDetector, '🍳', BotsMessageType.COOK_MEAL],
    [detectCookPotionDetector, '🧪', BotsMessageType.COOK_POTION],
  ])(
    'requires the marker and trailing cook command',
    (detector, marker, type) => {
      expect(detector.check('Рецепт — !зварити Овочевий салат', marker)).toBe(
        true,
      );
      expect(detector.check('Рецепт — !зварити ', marker)).toBe(false);
      expect(
        detector.check('Рецепт — !зварити Овочевий салат\nтекст', marker),
      ).toBe(false);
      expect(detector.type).toBe(type);
    },
  );
});

describe('cooked result detectors', () => {
  test.each(['🥕', '🍲', '🥗', '🌶', '🌶️', '🎃'])(
    'classifies supported meal marker %s as meal-cooked',
    (marker) => {
      expect(detectMealCookedDetector.check(COOKED_MEAL_MESSAGE, marker)).toBe(
        true,
      );
      expect(detectMealCookedDetector.type).toBe(BotsMessageType.MEAL_COOKED);
    },
  );

  test('excludes potion text from cooked meals', () => {
    expect(detectMealCookedDetector.check('зварив міцне зілля!', '🍲')).toBe(
      false,
    );
  });

  test('classifies a cooked potion by marker and prefix', () => {
    expect(detectPotionCookedDetector.check(COOKED_POTION_MESSAGE, '🧪')).toBe(
      true,
    );
    expect(detectPotionCookedDetector.check('зварив Інший напій!', '🧪')).toBe(
      false,
    );
    expect(detectPotionCookedDetector.type).toBe(BotsMessageType.POTION_COOKED);
  });
});
