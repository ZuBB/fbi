import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { detectCaughtFishEpicDetector } from '../detect-caught-fish-epic.detector.js';
import { detectCaughtFishLegendaryDetector } from '../detect-caught-fish-legendary.detector.js';
import { detectCaughtFishRareDetector } from '../detect-caught-fish-rare.detector.js';
import { detectCaughtFishRegularDetector } from '../detect-caught-fish-regular.detector.js';

describe('caught fish detectors', () => {
  test('detects a legendary catch from its message type', () => {
    const message = '🎣✨ @gazdazubb ЗЛОВИВ 🦑 Кракен!!! +18483 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+670xp) 🚣14/110 ⏳23:47';

    expect(detectCaughtFishLegendaryDetector.check(message, '🎣✨')).toBe(true);
    expect(detectCaughtFishLegendaryDetector.type).toBe(BotsMessageType.CAUGHT_FISH_LEGENDARY);
  });

  test('detects an epic catch from its message type', () => {
    const message = '🎣🔥 @gazdazubb зловив 🐡 Білуга! +2218 хутро! Епічний улов! 💎 (+168xp) 🚣6/110 ⏳23:24';

    expect(detectCaughtFishEpicDetector.check(message, '🎣🔥')).toBe(true);
    expect(detectCaughtFishEpicDetector.type).toBe(BotsMessageType.CAUGHT_FISH_EPIC);
  });

  test('detects a rare catch from message type and content', () => {
    const message = '🎣 @gazdazubb зловив 🐠 Форель! +514 хутро! Рідкісна риба! 🌟 (+84xp) 🚣8/110 ⏳23:30';

    expect(detectCaughtFishRareDetector.check(message, '🎣')).toBe(true);
    expect(detectCaughtFishRegularDetector.check(message, '🎣')).toBe(false);
    expect(detectCaughtFishRareDetector.type).toBe(BotsMessageType.CAUGHT_FISH_RARE);
  });

  test('detects a regular catch from message type and content', () => {
    const message = '🎣 @papagelu зловив 🐟 Сом! +212 хутро (+16xp) 🚣2/110 🪱 ⏳00:27';

    expect(detectCaughtFishRegularDetector.check(message, '🎣')).toBe(true);
    expect(detectCaughtFishRareDetector.check(message, '🎣')).toBe(false);
    expect(detectCaughtFishRegularDetector.type).toBe(BotsMessageType.CAUGHT_FISH_REGULAR);
  });
});
