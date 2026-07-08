import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../client.js';
import { closeInMemoryDatabase, createInMemoryDatabase } from '../../test-utils.js';
import { GoodsRepository } from '../goods-repository.js';

describe('GoodsRepository', () => {
  let db: AppDatabase;
  let repository: GoodsRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new GoodsRepository(db);
  });

  afterEach(() => {
    closeInMemoryDatabase(db);
  });

  test('inserts and updates market snapshot goods', async () => {
    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:00:00.000Z',
      items: [
        { name: 'Гриб', quantity: 47, price: 540 },
        { name: "Черв'як", quantity: 18, price: 180 },
      ],
    });

    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:05:00.000Z',
      items: [
        { name: 'Гриб', quantity: 12, price: 600 },
      ],
    });

    const rows = await repository.findGoodsByOwner('bot');

    expect(rows).toMatchObject([
      {
        name: 'Гриб',
        quantity: 12,
        price: 600,
        observed_at: '2026-07-08T10:05:00.000Z',
      },
      {
        name: "Черв'як",
        quantity: 0,
        price: 180,
        observed_at: '2026-07-08T10:05:00.000Z',
      },
    ]);
  });

  test('does not zero goods owned by someone else', async () => {
    await repository.saveMarketSnapshot({
      ownedBy: 'player',
      observedAt: '2026-07-08T10:00:00.000Z',
      items: [
        { name: 'Лотос', quantity: 1, price: null },
      ],
    });

    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:05:00.000Z',
      items: [
        { name: 'Гриб', quantity: 12, price: 600 },
      ],
    });

    const rows = await repository.findGoodsByOwner('player');

    expect(rows).toMatchObject([
      {
        name: 'Лотос',
        quantity: 1,
        price: null,
        observed_at: '2026-07-08T10:00:00.000Z',
      },
    ]);
  });

  test('ignores empty snapshots', async () => {
    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:00:00.000Z',
      items: [
        { name: 'Гриб', quantity: 47, price: 540 },
      ],
    });

    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:05:00.000Z',
      items: [],
    });

    const rows = await repository.findGoodsByOwner('bot');

    expect(rows).toMatchObject([
      {
        name: 'Гриб',
        quantity: 47,
        price: 540,
        observed_at: '2026-07-08T10:00:00.000Z',
      },
    ]);
  });
});
