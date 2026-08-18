import { afterEach, describe, expect, test } from 'bun:test';

import { StatesRepository } from '../../../../infra/db/repositories/states-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { PLAYER_WATER_POSITION_STATE } from '../../../../shared/protocol/player-water-position.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { extractMessageTypeSourceStringHandler } from '../01-extract-message-type-source-string.handler.js';
import { extractMessageAdresseeHandler } from '../02-extract-message-adressee.handler.js';
import { normalizeMessageHandler } from '../03-normalize-message.handler.js';
import { detectBotMessageTypeHandler } from '../04-detect-bot-message-type.handler.js';
import { createPersistMessageHandler } from '../90-persist-message.handler.js';
import { createEnqueueingHandler } from '../91-enqueue-message-effects.handler.js';

describe('water recovery processor pipeline', () => {
  const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();
  afterEach(() => {
    for (const db of databases) closeInMemoryDatabase(db);
    databases.clear();
  });

  test('projects and recovers from the exact raw wave broadcast', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger());
    let event: MessageEventEnvelope = {
      messageId: 'wave-1',
      occuredAt: '2026-08-17T10:00:00.000Z',
      originalEvent: {
        channel: `#${FISHING_BOT_NAME}`,
        tags: {},
        message:
          '🌊 Хвиля перевернула човен @gazdazubb! Прибило до берега з 46 рибами (+16815💰) 🚣',
        self: false,
      },
      transformedEvent: {
        author: FISHING_BOT_NAME,
        addressee: null,
        messageTypeString: null,
        messageType: null,
        message:
          '🌊 Хвиля перевернула човен @gazdazubb! Прибило до берега з 46 рибами (+16815💰) 🚣',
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
    await createPersistMessageHandler({ db }).handle(event);
    await createEnqueueingHandler({ scheduler }).handle(event);

    const state = (await new StatesRepository(db).findCurrentStates()).find(
      (row) => row.object_type === PLAYER_WATER_POSITION_STATE,
    );
    expect(JSON.parse(state!.state)).toMatchObject({
      position: 'shore',
      evidence: 'pushed-to-shore',
    });
    expect(scheduler.urgent.list().map((row) => row.message)).toEqual([
      'виплисти',
    ]);
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({ id: 'water-recovery' }),
    );

    let confirmation: MessageEventEnvelope = {
      messageId: 'sail-1',
      occuredAt: '2026-08-17T10:00:01.000Z',
      originalEvent: {
        channel: `#${FISHING_BOT_NAME}`,
        tags: {},
        message:
          '🚢 @gazdazubb виплив! Бригантина (80 риб) | !рибалка ловити, !повернутись здати 🎣',
        self: false,
      },
      transformedEvent: {
        author: FISHING_BOT_NAME,
        addressee: null,
        messageTypeString: null,
        messageType: null,
        message:
          '🚢 @gazdazubb виплив! Бригантина (80 риб) | !рибалка ловити, !повернутись здати 🎣',
        meaning: null,
      },
    };
    for (const handler of [
      extractMessageTypeSourceStringHandler,
      extractMessageAdresseeHandler,
      normalizeMessageHandler,
      detectBotMessageTypeHandler,
    ]) {
      confirmation = (await handler.handle(confirmation))!;
    }
    await createPersistMessageHandler({ db }).handle(confirmation);
    await createEnqueueingHandler({ scheduler }).handle(confirmation);

    const confirmedState = (
      await new StatesRepository(db).findCurrentStates()
    ).find((row) => row.object_type === PLAYER_WATER_POSITION_STATE);
    expect(JSON.parse(confirmedState!.state)).toMatchObject({
      position: 'water',
      evidence: 'boat-left-marina',
    });
    expect(scheduler.timed.list()).not.toContainEqual(
      expect.objectContaining({ id: 'water-recovery' }),
    );
  });
});
