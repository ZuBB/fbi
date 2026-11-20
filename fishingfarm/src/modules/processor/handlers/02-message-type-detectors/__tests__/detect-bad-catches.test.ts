import { expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';
import {
  badCatchLine,
  MUTE_VARIANTS,
  COOLDOWN_PENALTY_VARIANTS,
} from '../../../testing/bad-catch-lines.js';
import { filterOutMessageHandler } from '../../00-filter-out-message.handler.js';
import { extractMessageTypeSourceStringHandler } from '../../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../../04-detect-bot-message-type.handler.js';

const detect = async (raw: string): Promise<BotsMessageType | null> => {
  let event: MessageEventEnvelope | null = {
    messageId: 'bad-catch-fixture',
    occuredAt: '2026-11-18T12:00:00.000Z',
    originalEvent: {
      channel: `#${FISHING_BOT_NAME}`,
      tags: {},
      message: raw,
      self: false,
    },
    transformedEvent: {
      author: FISHING_BOT_NAME,
      addressee: null,
      messageTypeString: null,
      messageType: null,
      message: raw,
      meaning: null,
    },
  };

  for (const handler of [
    filterOutMessageHandler,
    extractMessageTypeSourceStringHandler,
    extractMessageAdresseeHandler,
    normalizeMessageHandler,
    detectBotMessageTypeHandler,
  ]) {
    event = event ? await handler.handle(event) : null;
  }

  return event?.transformedEvent.messageType ?? null;
};

test.each(MUTE_VARIANTS)('a %s catch is a mute', async (variant) => {
  expect(await detect(badCatchLine(variant, 'gazdazubb'))).toBe(
    BotsMessageType.FISHING_MUTE_PENALTY,
  );
});

test.each(COOLDOWN_PENALTY_VARIANTS)(
  'a %s catch only slows the rod',
  async (variant) => {
    expect(await detect(badCatchLine(variant, 'gazdazubb'))).toBe(
      BotsMessageType.FISHING_COOLDOWN_PENALTY,
    );
  },
);

test('a bad catch of a new kind stays a mute penalty', async () => {
  expect(await detect('🎣💀 @gazdazubb витягнув щось дивне! 👀')).toBe(
    BotsMessageType.FISHING_MUTE_PENALTY,
  );
});

test('cooldown words without the bad-catch marker are not a cooldown penalty', async () => {
  expect(
    await detect('🎣 @gazdazubb вудка ще сохне! Зачекай 59с, кулдаун 🎣'),
  ).not.toBe(BotsMessageType.FISHING_COOLDOWN_PENALTY);
});
