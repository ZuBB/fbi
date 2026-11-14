import { asc, and, eq, notInArray, sql } from 'drizzle-orm';

import {
  toGoodsCategory,
  type GoodsCategory,
} from '../../../shared/protocol/goods-catalog.js';
import type { AppDatabase } from '../client.js';
import {
  goods,
  goodsCatalog,
  goodsCatalogCandidates,
  type GoodsCatalogRow,
  type GoodsRow,
  type NewGoodsCatalogCandidateRow,
  type NewGoodsRow,
} from '../schema.js';

export type GoodsSnapshotItem = Pick<
  NewGoodsRow,
  'internal_name' | 'quantity'
> & {
  price: number | null;
};

// A catalogued good as the world sees it.
export type CatalogEntry = {
  // What the game calls it.
  name: string;
  category: GoodsCategory | null;
  // The extended prestige level that mints it.
  epLevel: number | null;
};

type SaveGoodsSnapshotOptions = {
  ownedBy: string;
  observedAt: string;
  items: GoodsSnapshotItem[];
};

export class GoodsRepository {
  constructor(private readonly db: AppDatabase) {}

  async saveGoodsSnapshot({
    ownedBy,
    observedAt,
    items,
  }: SaveGoodsSnapshotOptions): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const itemsByInternalName = new Map(
      items.map((item): [string, GoodsSnapshotItem] => [
        item.internal_name,
        item,
      ]),
    );
    const uniqueItems = [...itemsByInternalName.values()];
    const internalNames = uniqueItems.map((item): string => item.internal_name);

    this.db.transaction((tx): void => {
      for (const item of uniqueItems) {
        tx.insert(goods)
          .values({
            internal_name: item.internal_name,
            quantity: item.quantity,
            price: item.price,
            owned_by: ownedBy,
            observed_at: observedAt,
          })
          .onConflictDoUpdate({
            target: [goods.owned_by, goods.internal_name],
            set: {
              quantity: sql`excluded.quantity`,
              price: sql`excluded.price`,
              observed_at: sql`excluded.observed_at`,
            },
          })
          .run();
      }

      tx.delete(goods)
        .where(
          and(
            eq(goods.owned_by, ownedBy),
            notInArray(goods.internal_name, internalNames),
          ),
        )
        .run();
    });
  }

  // An empty inventory has no items to snapshot, so its goods are removed.
  clearGoods(ownedBy: string): void {
    this.db.delete(goods).where(eq(goods.owned_by, ownedBy)).run();
  }

  async saveMarketSnapshot(snapshot: SaveGoodsSnapshotOptions): Promise<void> {
    await this.saveGoodsSnapshot(snapshot);
  }

  async findGoodsByOwner(ownedBy: string): Promise<GoodsRow[]> {
    return this.db
      .select()
      .from(goods)
      .where(eq(goods.owned_by, ownedBy))
      .orderBy(asc(goods.internal_name));
  }

  async findGoodsCatalog(): Promise<GoodsCatalogRow[]> {
    return this.db.select().from(goodsCatalog).orderBy(asc(goodsCatalog.id));
  }

  // Each catalogued item that has a name, by internal name.
  findCatalogEntries(): Map<string, CatalogEntry> {
    const rows = this.db
      .select({
        internalName: goodsCatalog.internal_name,
        externalName: goodsCatalog.external_name,
        category: goodsCatalog.category,
        epLevel: goodsCatalog.ep_level,
      })
      .from(goodsCatalog)
      .all();

    return new Map(
      rows.flatMap((row): [string, CatalogEntry][] => {
        if (!row.externalName) {
          return [];
        }

        const category = toGoodsCategory(row.category);

        return [
          [
            row.internalName,
            { name: row.externalName, category, epLevel: row.epLevel },
          ],
        ];
      }),
    );
  }

  async recordGoodsCatalogCandidates(
    candidates: NewGoodsCatalogCandidateRow[],
  ): Promise<void> {
    if (candidates.length === 0) {
      return;
    }

    const uniqueCandidates = [
      ...new Map(
        candidates.map((candidate): [string, NewGoodsCatalogCandidateRow] => [
          candidate.candidate_key,
          candidate,
        ]),
      ).values(),
    ];

    this.db.transaction((tx): void => {
      for (const candidate of uniqueCandidates) {
        tx.insert(goodsCatalogCandidates)
          .values(candidate)
          .onConflictDoUpdate({
            target: goodsCatalogCandidates.candidate_key,
            set: {
              icon: sql`excluded.icon`,
              external_name: sql`excluded.external_name`,
              raw_segment: sql`excluded.raw_segment`,
              message_type: sql`excluded.message_type`,
              first_seen_in: sql`coalesce(${goodsCatalogCandidates.first_seen_in}, excluded.first_seen_in)`,
              last_seen_at: sql`excluded.last_seen_at`,
              seen_count: sql`${goodsCatalogCandidates.seen_count} + 1`,
            },
          })
          .run();
      }
    });
  }
}
