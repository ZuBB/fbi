import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectPoliceCheckWaitingDetector } from '../detect-police-check-waiting.detector.js';

describe('detectPoliceCheckWaitingDetector', () => {
  test('detects fishing police waiting warnings', () => {
    expect(
      detectPoliceCheckWaitingDetector.check(
        'інспектор чекає відповіді! Залишилось ~2 хв! 🚔',
        '⚠️',
      ),
    ).toBe(true);
    expect(detectPoliceCheckWaitingDetector.type).toBe(
      BotsMessageType.POLICE_CHECK_WAITING,
    );
  });

  test('ignores other warning messages', () => {
    expect(
      detectPoliceCheckWaitingDetector.check('престиж підвищено', '⚠️'),
    ).toBe(false);
    expect(
      detectPoliceCheckWaitingDetector.check(
        'інспектор чекає відповіді! Залишилось ~2 хв! 🚔',
        null,
      ),
    ).toBe(false);
  });
});
