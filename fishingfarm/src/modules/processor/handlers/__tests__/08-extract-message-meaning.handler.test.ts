import { describe, expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createExtractMessageMeaningHandler } from '../08-extract-message-meaning.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (message: string): MessageEventEnvelope => ({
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
    messageType: BotsMessageType.INVENTORY,
    message,
    meaning: null,
  },
});

describe('createExtractMessageMeaningHandler', () => {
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
