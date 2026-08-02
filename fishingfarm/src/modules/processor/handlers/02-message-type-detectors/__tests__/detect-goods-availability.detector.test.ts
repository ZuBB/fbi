import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectGoodsAvailabilityDetector } from '../detect-goods-availability.detector.js';

describe('detectGoodsAvailabilityDetector', () => {
  test('detects market goods availability messages', () => {
    expect(
      detectGoodsAvailabilityDetector.check(
        'Базар: 🍄Гриб x47 (540💰)📈 — !купити <назва>',
        '🏪',
      ),
    ).toBe(true);
    expect(detectGoodsAvailabilityDetector.type).toBe(
      BotsMessageType.GOODS_AVAILABILITY,
    );
  });

  test('ignores other shop messages', () => {
    expect(detectGoodsAvailabilityDetector.check('Щось інше', '🏪')).toBe(
      false,
    );
    expect(
      detectGoodsAvailabilityDetector.check('Базар: 🍄Гриб x47 (540💰)', null),
    ).toBe(false);
  });
});
