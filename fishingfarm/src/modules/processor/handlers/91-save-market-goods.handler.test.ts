import { describe, expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../infra/db/index.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import { createSaveMarketGoodsHandler } from './91-save-market-goods.handler.js';

const createEnvelope = (
  items: unknown[],
  malformedSegments: string[] = [],
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-07-08T10:00:00.000Z',
  originalEvent: {
    channel: '#homkasfishingbot',
    tags: {},
    message: '',
    self: false,
  },
  transformedEvent: {
    author: 'HomkasFishingBot',
    addressee: null,
    messageTypeString: '🏪',
    messageType: BotsMessageType.GOODS_AVAILABILITY,
    message: 'Базар: 🍄Гриб x47 (540💰)📈',
    meaning: {
      objectType: BotsMessageType.GOODS_AVAILABILITY,
      state: {
        items,
        malformedSegments,
      },
    },
  },
});

describe('createSaveMarketGoodsHandler', () => {
  test('stores parsed market goods as bot snapshot', async () => {
    const snapshots: unknown[] = [];
    const handler = createSaveMarketGoodsHandler({
      goodsRepository: {
        async saveMarketSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
    });

    await handler.handle(createEnvelope([
      { name: 'Гриб', quantity: 47, price: 540 },
    ]));

    expect(snapshots).toEqual([
      {
        ownedBy: 'homkasfishingbot',
        observedAt: '2026-07-08T10:00:00.000Z',
        items: [
          { name: 'Гриб', quantity: 47, price: 540 },
        ],
      },
    ]);
  });

  test('logs malformed segments and still stores valid items', async () => {
    const snapshots: unknown[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveMarketGoodsHandler({
      goodsRepository: {
        async saveMarketSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string, meta?: unknown) {
          warnings.push({ message, meta });
        },
      } as unknown as LoggerInstance,
    });

    await handler.handle(createEnvelope(
      [{ name: 'Гриб', quantity: 47, price: 540 }],
      ['без кількості'],
    ));

    expect(snapshots).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      message: 'Skipped malformed market goods segments',
      meta: {
        malformedSegments: ['без кількості'],
      },
    });
  });

  test('logs and skips persistence when no items are parsed', async () => {
    const snapshots: unknown[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveMarketGoodsHandler({
      goodsRepository: {
        async saveMarketSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string, meta?: unknown) {
          warnings.push({ message, meta });
        },
      } as unknown as LoggerInstance,
    });

    await handler.handle(createEnvelope([], ['bad segment']));

    expect(snapshots).toEqual([]);
    expect(warnings).toHaveLength(2);
    expect(warnings[warnings.length - 1]).toMatchObject({
      message: 'Skipped market goods snapshot with no parsed items',
    });
  });
});
