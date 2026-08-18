import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';
import { detectBotMessageTypeHandler } from '../../04-detect-bot-message-type.handler.js';
import { detectAlreadyOnWaterDetector } from '../detect-already-on-water.detector.js';
import { detectPushedToShoreDetector } from '../detect-pushed-to-shore.detector.js';

describe('detectPushedToShoreDetector', () => {
  test('detects pushed-to-shore and flipped-boat messages', () => {
    expect(
      detectPushedToShoreDetector.check('Прибило до берега з 27 рибами', null),
    ).toBe(true);
    expect(
      detectPushedToShoreDetector.check(
        'Хвиля перевернула човен @gazdazubb!',
        null,
      ),
    ).toBe(true);
    expect(detectPushedToShoreDetector.type).toBe(
      BotsMessageType.PUSHED_TO_SHORE,
    );
  });

  test('classifies an anchor-prefixed sleep message as pushed to shore', () => {
    const data = {
      messageId: 'message-1',
      occuredAt: '2026-07-29T00:00:00.000Z',
      originalEvent: {
        channel: '#homkasfishingbot',
        tags: {},
        message:
          '⚓ @gazdazubb заснув на воді! Човен прибило до берега порожнім 😴🚣',
        self: false,
      },
      transformedEvent: {
        author: 'homkasfishingbot',
        addressee: '@gazdazubb',
        messageTypeString: '⚓',
        messageType: null,
        message: 'заснув на воді! Човен прибило до берега порожнім 😴🚣',
        meaning: null,
      },
    } satisfies MessageEventEnvelope;

    const result = detectBotMessageTypeHandler.handle(data);

    expect(
      result && !(result instanceof Promise)
        ? result.transformedEvent.messageType
        : null,
    ).toBe(BotsMessageType.PUSHED_TO_SHORE);
  });

  test('classifies already-on-water as authoritative water evidence', () => {
    expect(
      detectAlreadyOnWaterDetector.check(
        'ти вже на воді! Лови рибу або !повернутись 🚣',
        null,
      ),
    ).toBe(true);
    expect(detectAlreadyOnWaterDetector.type).toBe(
      BotsMessageType.ALREADY_ON_WATER,
    );
  });
});
