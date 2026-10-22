import { describe, expect, test } from 'bun:test';

import type { GoodsRepository } from '../../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import type { Logger } from '../../../../shared/services/logger.js';
import { createSaveInventoryGoodsHandler } from '../90-persistence/save-inventory-goods.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  items: unknown[],
  malformedSegments: string[] = [],
  addressee: string | null = '@gazdazubb',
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
    addressee,
    messageTypeString: '🎒',
    messageType: BotsMessageType.INVENTORY,
    message: '(157/270): 🧅Цибуля x4',
    meaning: {
      objectType: BotsMessageType.INVENTORY,
      state: {
        capacity: { used: 157, total: 270 },
        items,
        malformedSegments,
      },
    },
  },
});

describe('90 persistence: inventory goods', () => {
  test('stores parsed inventory goods under the addressee owner', async () => {
    const snapshots: unknown[] = [];
    const handler = createSaveInventoryGoodsHandler({
      goodsRepository: {
        async saveGoodsSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
    });

    await handler.handle(
      createEnvelope([{ internalName: 'onion', quantity: 4 }]),
    );

    expect(snapshots).toEqual([
      {
        ownedBy: 'gazdazubb',
        observedAt: '2026-07-08T10:00:00.000Z',
        items: [{ internal_name: 'onion', quantity: 4, price: null }],
      },
    ]);
  });

  test('logs malformed segments and still stores valid items', async () => {
    const snapshots: unknown[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveInventoryGoodsHandler({
      goodsRepository: {
        async saveGoodsSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string, meta?: Record<string, unknown>) {
          warnings.push({ message, meta });
        },
      } as unknown as Logger,
    });

    await handler.handle(
      createEnvelope(
        [{ internalName: 'onion', quantity: 4 }],
        ['без кількості'],
      ),
    );

    expect(snapshots).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      message: 'Skipped malformed inventory goods segments',
      meta: {
        addressee: '@gazdazubb',
        malformedSegmentCount: 1,
      },
    });
  });

  test('logs and skips persistence without addressee', async () => {
    const snapshots: unknown[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveInventoryGoodsHandler({
      goodsRepository: {
        async saveGoodsSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string, meta?: Record<string, unknown>) {
          warnings.push({ message, meta });
        },
      } as unknown as Logger,
    });

    await handler.handle(
      createEnvelope([{ internalName: 'onion', quantity: 4 }], [], null),
    );

    expect(snapshots).toEqual([]);
    expect(warnings).toEqual([
      {
        message: 'Skipped inventory goods snapshot without addressee',
        meta: {
          reason: 'missing_addressee',
        },
      },
    ]);
  });

  test('clears the goods of an empty inventory without warnings', async () => {
    const cleared: string[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveInventoryGoodsHandler({
      goodsRepository: {
        clearGoods(ownedBy: string) {
          cleared.push(ownedBy);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string) {
          warnings.push(message);
        },
      } as unknown as Logger,
    });

    await handler.handle(createEnvelope([], [], '@linenmornings'));

    expect(cleared).toEqual(['linenmornings']);
    expect(warnings).toEqual([]);
  });

  test('logs and skips persistence when no items are parsed', async () => {
    const snapshots: unknown[] = [];
    const warnings: unknown[] = [];
    const handler = createSaveInventoryGoodsHandler({
      goodsRepository: {
        async saveGoodsSnapshot(snapshot: unknown) {
          snapshots.push(snapshot);
        },
      } as unknown as GoodsRepository,
      logger: {
        warn(message: string, meta?: Record<string, unknown>) {
          warnings.push({ message, meta });
        },
      } as unknown as Logger,
    });

    await handler.handle(createEnvelope([], ['bad segment']));

    expect(snapshots).toEqual([]);
    expect(warnings).toHaveLength(2);
    expect(warnings[warnings.length - 1]).toMatchObject({
      message: 'Skipped inventory goods snapshot with no parsed items',
    });
  });
});
