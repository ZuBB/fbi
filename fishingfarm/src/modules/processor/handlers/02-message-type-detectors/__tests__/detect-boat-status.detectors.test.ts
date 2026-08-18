import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';
import { extractMessageTypeSourceStringHandler } from '../../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../../04-detect-bot-message-type.handler.js';

const classify = async (rawMessage: string): Promise<MessageEventEnvelope> => {
  let event: MessageEventEnvelope = {
    messageId: 'message-1',
    occuredAt: '2026-08-17T10:00:00.000Z',
    originalEvent: {
      channel: `#${FISHING_BOT_NAME}`,
      tags: {},
      message: rawMessage,
      self: false,
    },
    transformedEvent: {
      author: FISHING_BOT_NAME,
      addressee: null,
      messageTypeString: null,
      messageType: null,
      message: rawMessage,
      meaning: null,
    },
  };
  for (const handler of [
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
  ]) {
    event = (await handler.handle(event))!;
  }
  return event;
};

describe('boat status message detectors', () => {
  test('classifies catch statistics without implying shore', async () => {
    const result = await classify(
      '🚣 @gazdazubb: 70/110 | 47 звич | 21 рідк | 2 епіч | 💰 26718',
    );
    expect(result.transformedEvent).toMatchObject({
      addressee: '@gazdazubb',
      message: '70/110 | 47 звич | 21 рідк | 2 епіч | 💰 26718',
      messageType: BotsMessageType.SUMMARY_OF_CATCH,
    });
  });

  test('classifies selling the catch as authoritative shore evidence', async () => {
    const result = await classify('🚣 @gazdazubb здав 80 риб → +59429💰');
    expect(result.transformedEvent).toMatchObject({
      addressee: '@gazdazubb',
      message: 'здав 80 риб → +59429💰',
      messageType: BotsMessageType.END_FISHING,
    });
  });
});
