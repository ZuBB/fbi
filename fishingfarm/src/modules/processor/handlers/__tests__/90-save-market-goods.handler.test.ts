import { describe, expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { LoggerInstance } from '../../../../shared/services/logger.js';
import { createSaveMarketGoodsHandler } from '../90-persistence/save-market-goods.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  items: unknown[],
  malformedSegments: string[] = [],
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

describe('90 persistence: market goods', () => {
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
      { internalName: 'mushroom', quantity: 47, price: 540 },
    ]));

    expect(snapshots).toEqual([
      {
        ownedBy: FISHING_BOT_NAME,
        observedAt: '2026-07-08T10:00:00.000Z',
        items: [
          { internal_name: 'mushroom', quantity: 47, price: 540 },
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
        warn(meta: Record<string, unknown>, message?: string) {
          warnings.push({ message, meta });
        },
      } as unknown as LoggerInstance,
    });

    await handler.handle(createEnvelope(
      [{ internalName: 'mushroom', quantity: 47, price: 540 }],
      ['без кількості'],
    ));

    expect(snapshots).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      message: 'Skipped malformed market goods segments',
      meta: {
        malformedSegmentCount: 1,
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
        warn(meta: Record<string, unknown>, message?: string) {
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
