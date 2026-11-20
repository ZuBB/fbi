import { afterEach, describe, expect, test } from 'bun:test';

import type {
  AppDatabase,
  FishingPoliceQuestionsRepository,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import { createFishingPoliceHandler } from '../80-handle-fishing-police.handler.js';
import { createPersistMessageHandler } from '../90-persist-message.handler.js';
import { createEnqueueingHandler } from '../91-enqueue-message-effects.handler.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();

afterEach(() => {
  for (const db of databases) closeInMemoryDatabase(db);
  databases.clear();
});

const createEvent = (
  messageType: BotsMessageType | null = null,
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-17T10:00:00.000Z',
  originalEvent: {} as MessageEventEnvelope['originalEvent'],
  transformedEvent: {
    addressee: '@gazdazubb',
    author: 'fishbot',
    meaning: null,
    message: 'message',
    messageType,
    messageTypeString: null,
  },
});

describe('80/90/91 processor tail coordinators', () => {
  test('persistence passes an unmatched event through', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const event = createEvent();

    expect(await createPersistMessageHandler({ db }).handle(event)).toBe(event);
  });

  test('fishing-police coordinator propagates queue failures', async () => {
    const event = createEvent(BotsMessageType.FISHING_POLICE);
    const failure = new Error('queue unavailable');
    const handler = createFishingPoliceHandler({
      findOwnPlayer: ourPlayer,
      fishingPoliceQuestionsRepository: {} as FishingPoliceQuestionsRepository,
      ollamaQuestionQueue: {
        add: () => Promise.reject(failure),
      },
      scheduler: {
        pause() {},
        async pauseUntil() {},
        async resume() {},
      } as unknown as MessageScheduler,
    });

    expect(handler.handle(event)).rejects.toBe(failure);
  });

  test('enqueueing coordinator passes unmatched messages through unchanged', async () => {
    const event = createEvent();
    const handler = createEnqueueingHandler({
      db: {} as AppDatabase,
      findOwnPlayer: ourPlayer,
      scheduler: {} as MessageScheduler,
    });

    expect(await handler.handle(event)).toBe(event);
  });
});
