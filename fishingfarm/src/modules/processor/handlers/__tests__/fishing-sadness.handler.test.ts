import { afterEach, describe, expect, test } from 'bun:test';

import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { extractFishingSadnessMeaning } from '../08-meaning-extractors/fishing-sadness-meaning.extractor.js';
import { createPauseForFishingSadnessHandler } from '../91-enqueueing/pause-for-fishing-sadness.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();

afterEach(() => {
  for (const db of databases) closeInMemoryDatabase(db);
  databases.clear();
});

const messages = [
  ['зачепив токсичну водорість! Мут 1 хв! ☣️🤢', 1],
  ['спіймав медузу-електрика! Вдарило струмом — мут 5 хв! ⚡🪼', 5],
  ['наступив на морського їжака! Мут 1.5 хв! 🦔😵', 1.5],
  ['відкрив склянку зі злим духом! Дух розлютився — мут 10 хв! 😱', 10],
  ['зачепив водорість! Мут 1,5 хв!', 1.5],
] as const;

describe('fishing sadness handling', () => {
  test('extracts integer and decimal mute durations', () => {
    for (const [message, durationMinutes] of messages) {
      expect(extractFishingSadnessMeaning(message)).toEqual({
        objectType: BotsMessageType.FISHING_SADNESS,
        state: { durationMinutes },
      });
    }
  });

  test('rejects missing, zero, negative, and malformed durations', () => {
    expect(extractFishingSadnessMeaning('Мут хв!')).toBeNull();
    expect(extractFishingSadnessMeaning('Мут 0 хв!')).toBeNull();
    expect(extractFishingSadnessMeaning('Мут -1 хв!')).toBeNull();
    expect(extractFishingSadnessMeaning('Мут багато хв!')).toBeNull();
  });

  test('immediately hard-pauses only for the configured player and extends the deadline', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-30T10:00:00.000Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createPauseForFishingSadnessHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
    });
    const event = {
      messageId: 'mute-1',
      occuredAt: '2026-07-19T22:25:21.471Z',
      originalEvent: {} as MessageEventEnvelope['originalEvent'],
      transformedEvent: {
        author: 'homkasfishingbot',
        addressee: '@gazdazubb',
        messageTypeString: '🎣💀',
        messageType: BotsMessageType.FISHING_SADNESS,
        message: 'зачепив токсичну водорість! Мут 1 хв!',
        meaning: extractFishingSadnessMeaning(
          'зачепив токсичну водорість! Мут 1 хв!',
        ),
      },
    } satisfies MessageEventEnvelope;

    await handler.handle(event);
    expect(scheduler.getPauseState()).toEqual([
      {
        reason: BotsMessageType.FISHING_SADNESS,
        playerId: '@gazdazubb',
        scope: 'all',
        until: new Date(nowMs + 60_000),
      },
    ]);

    nowMs += 10_000;
    event.transformedEvent.meaning =
      extractFishingSadnessMeaning('Мут 0.5 хв!');
    await handler.handle(event);
    expect(scheduler.getPauseState()[0]?.until).toEqual(
      new Date(Date.parse('2026-07-30T10:01:00.000Z')),
    );

    event.transformedEvent.addressee = '@another_player';
    event.transformedEvent.meaning = extractFishingSadnessMeaning('Мут 10 хв!');
    await handler.handle(event);
    expect(scheduler.getPauseState()[0]?.until).toEqual(
      new Date(Date.parse('2026-07-30T10:01:00.000Z')),
    );
  });
});
