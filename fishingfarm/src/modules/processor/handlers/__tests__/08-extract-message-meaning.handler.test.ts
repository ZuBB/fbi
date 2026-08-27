import { describe, expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createExtractMessageMeaningHandler } from '../08-extract-message-meaning.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  message: string,
  messageType = BotsMessageType.INVENTORY,
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-08T10:00:00.000Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message: '',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee: '@gazdazubb',
    messageTypeString: '🎒',
    messageType,
    message,
    meaning: null,
  },
});

describe('createExtractMessageMeaningHandler', () => {
  test.each([
    BotsMessageType.CAUGHT_FISH_REGULAR,
    BotsMessageType.CAUGHT_FISH_RARE,
    BotsMessageType.CAUGHT_FISH_EPIC,
    BotsMessageType.CAUGHT_FISH_LEGENDARY,
  ])('extracts a full boat from %s', async (messageType) => {
    const handler = createExtractMessageMeaningHandler({
      goodsRepository: {} as GoodsRepository,
    });

    const result = await handler.handle(
      createEnvelope('зловив рибу 🚣110/110 ⏳00:14', messageType),
    );

    expect(result?.transformedEvent.meaning).toEqual({
      objectType: BotsMessageType.CAUGHT_FISH,
      state: { currentBoatLoad: 110, boatCapacity: 110 },
    });
  });

  test('extracts a non-full boat and ignores a missing boat load', async () => {
    const handler = createExtractMessageMeaningHandler({
      goodsRepository: {} as GoodsRepository,
    });

    const partial = await handler.handle(
      createEnvelope(
        'зловив рибу 🚣21/110 ⏳00:14',
        BotsMessageType.CAUGHT_FISH_EPIC,
      ),
    );
    const missing = await handler.handle(
      createEnvelope('зловив рибу', BotsMessageType.CAUGHT_FISH_LEGENDARY),
    );

    expect(partial?.transformedEvent.meaning?.state).toEqual({
      currentBoatLoad: 21,
      boatCapacity: 110,
    });
    expect(missing?.transformedEvent.meaning).toBeNull();
  });

  test('loads goods catalog through cache and records unknown candidates', async () => {
    const candidates: unknown[] = [];
    let catalogLoads = 0;
    const handler = createExtractMessageMeaningHandler({
      goodsRepository: {
        async findGoodsCatalog() {
          catalogLoads += 1;

          return [
            {
              id: 1,
              internal_name: 'onion',
              icon: '🧅',
              external_name: 'Цибуля',
              created_at: '2026-07-08T10:00:00.000Z',
              updated_at: '2026-07-08T10:00:00.000Z',
            },
          ];
        },
        async recordGoodsCatalogCandidates(records: unknown[]) {
          candidates.push(...records);
        },
      } as unknown as GoodsRepository,
    });

    const first = await handler.handle(createEnvelope('(1/10): 🧅 x1'));
    const second = await handler.handle(createEnvelope('(1/10): 🧪 x2'));

    expect(catalogLoads).toBe(1);
    expect(first?.transformedEvent.meaning?.state.items).toEqual([
      { internalName: 'onion', quantity: 1 },
    ]);
    expect(second?.transformedEvent.meaning?.state.items).toEqual([]);
    expect(second?.transformedEvent.meaning?.state.malformedSegments).toEqual([
      '🧪 x2',
    ]);
    expect(candidates).toEqual([
      {
        candidate_key: 'inventory|🧪|',
        icon: '🧪',
        external_name: null,
        raw_segment: '🧪 x2',
        message_type: BotsMessageType.INVENTORY,
        first_seen_at: '2026-07-08T10:00:00.000Z',
        first_seen_in: 'message-1',
        last_seen_at: '2026-07-08T10:00:00.000Z',
      },
    ]);
  });
});
