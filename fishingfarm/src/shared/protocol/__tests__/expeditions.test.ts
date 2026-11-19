import { describe, expect, test } from 'bun:test';

import {
  EXPEDITIONS,
  ExpeditionId,
  expeditionById,
  expeditionByTitle,
  LEVEL_GOODS,
} from '../expeditions.js';
import { CATALOG_GOODS, GoodsCategory } from '../goods-catalog.js';

const ARTIFACTS = new Set(
  CATALOG_GOODS.filter(
    (good): boolean => good.category === GoodsCategory.Artifact,
  ).map((good): string => good.id),
);

describe('expedition game data', () => {
  test('every expedition has an entry, in the order they open', () => {
    expect(EXPEDITIONS.map((expedition) => expedition.id)).toEqual(
      Object.values(ExpeditionId),
    );
    expect(EXPEDITIONS.map((expedition) => expedition.level)).toEqual(
      EXPEDITIONS.map((expedition) => expedition.level).toSorted(
        (left, right) => left - right,
      ),
    );
  });

  test('loot and level needs name catalog artifacts', () => {
    const named = [
      ...EXPEDITIONS.flatMap((expedition) => expedition.loot),
      ...Object.values(LEVEL_GOODS).flatMap((goods) => Object.keys(goods)),
    ];

    for (const id of named) {
      expect(ARTIFACTS.has(id)).toBe(true);
    }
  });

  test('every catalog artifact comes from one expedition', () => {
    const loot = EXPEDITIONS.flatMap((expedition) => expedition.loot);

    expect(loot.toSorted()).toEqual([...ARTIFACTS].toSorted());
  });

  test('finds an expedition by id and by the title the replies use', () => {
    expect(expeditionById(ExpeditionId.Ruins)?.title).toBe('Руїни');
    expect(expeditionByTitle('Печери')?.id).toBe(ExpeditionId.Caves);
    expect(expeditionByTitle('печери')?.id).toBe(ExpeditionId.Caves);
    expect(expeditionByTitle('Острів')).toBeNull();
  });
});
