import { asc, and, eq, notInArray, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { goods, type GoodsRow, type NewGoodsRow } from '../schema.js';

export type GoodsSnapshotItem = Pick<NewGoodsRow, 'name' | 'quantity'> & {
  price: number | null;
};

type SaveGoodsSnapshotOptions = {
  ownedBy: string;
  observedAt: string;
  items: GoodsSnapshotItem[];
};

export class GoodsRepository {
  constructor(private readonly db: AppDatabase) {}

  async saveGoodsSnapshot({ ownedBy, observedAt, items }: SaveGoodsSnapshotOptions) {
    if (items.length === 0) {
      return;
    }

    const itemsByName = new Map(items.map((item) => [item.name, item]));
    const uniqueItems = [...itemsByName.values()];
    const names = uniqueItems.map((item) => item.name);

    this.db.transaction((tx) => {
      for (const item of uniqueItems) {
        tx
          .insert(goods)
          .values({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
            owned_by: ownedBy,
            observed_at: observedAt,
          })
          .onConflictDoUpdate({
            target: [goods.owned_by, goods.name],
            set: {
              quantity: sql`excluded.quantity`,
              price: sql`excluded.price`,
              observed_at: sql`excluded.observed_at`,
            },
          })
          .run();
      }

      tx
        .update(goods)
        .set({
          quantity: 0,
          observed_at: observedAt,
        })
        .where(and(eq(goods.owned_by, ownedBy), notInArray(goods.name, names)))
        .run();
    });
  }

  async saveMarketSnapshot(snapshot: SaveGoodsSnapshotOptions) {
    await this.saveGoodsSnapshot(snapshot);
  }

  async findGoodsByOwner(ownedBy: string): Promise<GoodsRow[]> {
    return this.db
      .select()
      .from(goods)
      .where(eq(goods.owned_by, ownedBy))
      .orderBy(asc(goods.name));
  }
}
