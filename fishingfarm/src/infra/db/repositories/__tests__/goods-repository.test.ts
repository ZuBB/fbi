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

  test('inserts, updates, and removes missing market snapshot goods', async () => {
    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:00:00.000Z',
      items: [
        { internal_name: 'mushroom', quantity: 47, price: 540 },
        { internal_name: 'worm', quantity: 18, price: 180 },
      ],
    });

    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:05:00.000Z',
      items: [
        { internal_name: 'mushroom', quantity: 12, price: 600 },
      ],
    });

    const rows = await repository.findGoodsByOwner('bot');

    expect(rows).toMatchObject([
      {
        internal_name: 'mushroom',
        quantity: 12,
        price: 600,
        observed_at: '2026-07-08T10:05:00.000Z',
      },
    ]);
  });

  test('does not zero goods owned by someone else', async () => {
    await repository.saveMarketSnapshot({
      ownedBy: 'player',
      observedAt: '2026-07-08T10:00:00.000Z',
      items: [
        { internal_name: 'lotus', quantity: 1, price: null },
      ],
    });

    await repository.saveMarketSnapshot({
      ownedBy: 'bot',
      observedAt: '2026-07-08T10:05:00.000Z',
      items: [
        { internal_name: 'mushroom', quantity: 12, price: 600 },
      ],
    });

    const rows = await repository.findGoodsByOwner('player');

    expect(rows).toMatchObject([
      {
        internal_name: 'lotus',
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
        { internal_name: 'mushroom', quantity: 47, price: 540 },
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
        internal_name: 'mushroom',
        quantity: 47,
        price: 540,
        observed_at: '2026-07-08T10:00:00.000Z',
      },
    ]);
  });

  test('loads seeded goods catalog in stable order', async () => {
    const catalog = await repository.findGoodsCatalog();

    expect(catalog.length).toBeGreaterThan(0);
    expect(catalog[0]?.internal_name).toBe('berries');
    expect(catalog).toContainEqual(
      expect.objectContaining({
        internal_name: 'sea_salt',
        icon: '🧂',
        external_name: 'Морська сіль',
      }),
    );
  });

  test('upserts unknown goods catalog candidates', async () => {
    await repository.recordGoodsCatalogCandidates([
      {
        candidate_key: 'inventory|🧪|',
        icon: '🧪',
        external_name: null,
        raw_segment: '🧪 x3',
        message_type: 'inventory',
        first_seen_at: '2026-07-08T10:00:00.000Z',
        first_seen_in: 'message-1',
        last_seen_at: '2026-07-08T10:00:00.000Z',
      },
    ]);
    await repository.recordGoodsCatalogCandidates([
      {
        candidate_key: 'inventory|🧪|',
        icon: '🧪',
        external_name: null,
        raw_segment: '🧪 x5',
        message_type: 'inventory',
        first_seen_at: '2026-07-08T10:05:00.000Z',
        first_seen_in: 'message-2',
        last_seen_at: '2026-07-08T10:05:00.000Z',
      },
    ]);

    const rows = db.$client
      .query<
        {
          raw_segment: string;
          seen_count: number;
          first_seen_at: string;
          first_seen_in: string;
          last_seen_at: string;
        },
        []
      >(`
        SELECT raw_segment, seen_count, first_seen_at, first_seen_in, last_seen_at
        FROM goods_catalog_candidates
        WHERE candidate_key = 'inventory|🧪|'
      `)
      .all();

    expect(rows).toEqual([
      {
        raw_segment: '🧪 x5',
        seen_count: 2,
        first_seen_at: '2026-07-08T10:00:00.000Z',
        first_seen_in: 'message-1',
        last_seen_at: '2026-07-08T10:05:00.000Z',
      },
    ]);
  });
});
