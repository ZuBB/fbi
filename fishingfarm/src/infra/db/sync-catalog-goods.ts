import { and, inArray, isNull, sql } from 'drizzle-orm';

import {
  CATALOG_GOODS,
  GoodsCategory,
} from '../../shared/protocol/goods-catalog.js';
import type { AppDatabase } from './client.js';
import { goodsCatalog } from './schema.js';

// The goods extended prestige level 1 mints, as the catalog already holds them.
// Extended prestige goods are dynamic: later levels' goods come in as data.
const FIRST_LEVEL_GOODS = [
  'coral_berry',
  'palm_oil',
  'tropical_salt',
  'exotic_moss',
];

// Runs after every migration. Writes the regular goods into the catalog by
// internal name: title, icon and category follow `CATALOG_GOODS`, a note
// stays, and no row is ever deleted. Level 1's extended prestige goods are
// only tagged, and only while they have no category, so a later change made
// in the catalog itself stays. Safe to run again and again.
export const syncCatalogGoods = (db: AppDatabase): void => {
  db.insert(goodsCatalog)
    .values(
      CATALOG_GOODS.map((good) => ({
        internal_name: good.id,
        external_name: good.title,
        icon: good.icon,
        category: good.category,
      })),
    )
    .onConflictDoUpdate({
      target: goodsCatalog.internal_name,
      set: {
        external_name: sql`excluded.external_name`,
        icon: sql`excluded.icon`,
        category: sql`excluded.category`,
        updated_at: sql`CURRENT_TIMESTAMP`,
      },
    })
    .run();

  db.update(goodsCatalog)
    .set({
      category: GoodsCategory.ExtendedPrestige,
      ep_level: 1,
      updated_at: sql`CURRENT_TIMESTAMP`,
    })
    .where(
      and(
        inArray(goodsCatalog.internal_name, FIRST_LEVEL_GOODS),
        isNull(goodsCatalog.category),
      ),
    )
    .run();
};
