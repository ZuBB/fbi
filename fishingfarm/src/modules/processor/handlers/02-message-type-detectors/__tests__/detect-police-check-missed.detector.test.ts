import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectPoliceCheckMissedDetector } from '../detect-police-check-missed.detector.js';
import { detectRobberyBustedDetector } from '../detect-robbery-busted.detector.js';

describe('detectPoliceCheckMissedDetector', () => {
  const message =
    '🚨 @gazdazubb проігнорував інспектора! Записано в протокол 📋🎣';

  test('detects the addressed missed police check', () => {
    expect(detectPoliceCheckMissedDetector.check(message, '🚨')).toBe(true);
    expect(detectPoliceCheckMissedDetector.type).toBe(
      BotsMessageType.POLICE_CHECK_MISSED,
    );
  });

  test('does not overlap robbery or another original message type', () => {
    const robbery = '🚨 @one спробував вкрасти хутро у @two, але ПОПАВСЯ';
    expect(detectPoliceCheckMissedDetector.check(robbery, '🚨')).toBe(false);
    expect(detectRobberyBustedDetector.check(message, '🚨')).toBe(false);
    expect(detectPoliceCheckMissedDetector.check(message, '📢')).toBe(false);
  });
});
