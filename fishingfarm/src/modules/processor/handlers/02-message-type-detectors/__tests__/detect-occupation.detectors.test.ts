import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { MESSAGE_TYPE_BY_MARKER } from '../../_message-type-markers.js';
import { detectBoatLeftMarinaDetector } from '../detect-boat-left-marina.detector.js';
import { detectGatheringReturnedDetector } from '../detect-gathering-returned.detector.js';
import { detectGatheringStartedDetector } from '../detect-gathering-started.detector.js';
import { detectMiningReturnedDetector } from '../detect-mining-returned.detector.js';
import { detectMiningStartedDetector } from '../detect-mining-started.detector.js';

describe('occupation message detectors', () => {
  test('does not classify occupation messages by marker alone', () => {
    for (const marker of ['⛏️', '💎⛏️', '🌿', '💎🌿'])
      expect(marker in MESSAGE_TYPE_BY_MARKER).toBe(false);
  });

  test.each([
    [
      detectMiningStartedDetector,
      '⛏️',
      'пішов у шахту на 120 хв',
      BotsMessageType.MINING_STARTED,
    ],
    [
      detectMiningStartedDetector,
      '💎⛏️',
      'пішов у шахту на 5 хв',
      BotsMessageType.MINING_STARTED,
    ],
    [
      detectGatheringStartedDetector,
      '🌿',
      'пішов на галявину на 120 хв',
      BotsMessageType.GATHERING_STARTED,
    ],
    [
      detectGatheringStartedDetector,
      '💎🌿',
      'пішов на галявину на 5 хв',
      BotsMessageType.GATHERING_STARTED,
    ],
    [
      detectMiningReturnedDetector,
      '⛏️',
      'повернувся з шахти! +5627💰',
      BotsMessageType.MINING_RETURNED,
    ],
    [
      detectMiningReturnedDetector,
      '💎⛏️',
      'повернувся з шахти достроково! Отримав половину: +2901💰',
      BotsMessageType.MINING_RETURNED,
    ],
    [
      detectGatheringReturnedDetector,
      '🌿',
      'повернувся з галявини! +4399💰',
      BotsMessageType.GATHERING_RETURNED,
    ],
    [
      detectGatheringReturnedDetector,
      '💎🌿',
      'повернувся з галявини достроково! Отримав половину: нічого 🌲',
      BotsMessageType.GATHERING_RETURNED,
    ],
  ] as const)(
    'requires marker and token',
    (detector, marker, message, type) => {
      expect(detector.check(message, marker)).toBe(true);
      expect(detector.type).toBe(type);
      expect(detector.check(message, null)).toBe(false);
      expect(detector.check(message, '🎒')).toBe(false);
      expect(detector.check('непов’язане повідомлення', marker)).toBe(false);
    },
  );

  test.each(['🚢', '🛳️', '⛵'])(
    'detects leaving the marina independently of boat-tier marker %s',
    (marker) => {
      expect(
        detectBoatLeftMarinaDetector.check(
          'виплив! Бригантина (80 риб) | !рибалка ловити',
          marker,
        ),
      ).toBe(true);
      expect(detectBoatLeftMarinaDetector.type).toBe(
        BotsMessageType.BOAT_LEFT_MARINA,
      );
    },
  );
});
