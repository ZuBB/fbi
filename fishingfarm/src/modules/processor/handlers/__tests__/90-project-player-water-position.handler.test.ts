import { describe, expect, test } from 'bun:test';

import type { StatesRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createProjectPlayerWaterPositionCase } from '../90-persistence/project-player-water-position.case.js';

const event = (messageType: BotsMessageType): MessageEventEnvelope => ({
  messageId: messageType,
  occuredAt: '2026-08-17T10:00:00.000Z',
  originalEvent: {} as MessageEventEnvelope['originalEvent'],
  transformedEvent: {
    addressee: '@GazdaZuBB',
    author: 'homkasfishingbot',
    meaning: null,
    message: messageType,
    messageType,
    messageTypeString: null,
  },
});

describe('player water position projection', () => {
  test.each([
    BotsMessageType.PUSHED_TO_SHORE,
    BotsMessageType.RETURN_FROM_FISHING,
    BotsMessageType.END_FISHING,
    BotsMessageType.ACTION_REQUIRES_SAILING,
  ])('projects shore from %s', async (messageType) => {
    const states: string[] = [];
    const handler = createProjectPlayerWaterPositionCase({
      upsertPlayerState(row: { state: string }) {
        states.push(row.state);
        return Promise.resolve();
      },
    } as unknown as StatesRepository);
    await handler.handle(event(messageType));
    expect(JSON.parse(states[0])).toMatchObject({
      position: 'shore',
      evidence: messageType,
    });
  });

  test.each([
    BotsMessageType.BOAT_LEFT_MARINA,
    BotsMessageType.ALREADY_ON_WATER,
  ])('projects water from %s', async (messageType) => {
    const states: string[] = [];
    const handler = createProjectPlayerWaterPositionCase({
      upsertPlayerState(row: { state: string }) {
        states.push(row.state);
        return Promise.resolve();
      },
    } as unknown as StatesRepository);
    await handler.handle(event(messageType));
    expect(JSON.parse(states[0])).toMatchObject({
      position: 'water',
      evidence: messageType,
    });
  });
});
