import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectPushedToShoreDetector } from '../detect-pushed-to-shore.detector.js';

describe('detectPushedToShoreDetector', () => {
  test('detects pushed-to-shore and flipped-boat messages', () => {
    expect(detectPushedToShoreDetector.check('Прибило до берега з 27 рибами', null)).toBe(
      true,
    );
    expect(detectPushedToShoreDetector.check('Хвиля перевернула човен @gazdazubb!', null)).toBe(
      true,
    );
    expect(detectPushedToShoreDetector.type).toBe(BotsMessageType.PUSHED_TO_SHORE);
  });
});
