import { describe, expect, test } from 'bun:test';

import type { GoodsCatalogEntry } from '../goods-catalog-resolver.js';
import { extractHaulMeaning } from '../haul-meaning.extractor.js';

const GOODS_CATALOG: GoodsCatalogEntry[] = [
  { internalName: 'stone', icon: '🪨', externalName: 'камінь' },
  { internalName: 'worm', icon: '🪱', externalName: "Черв'як" },
  { internalName: 'palm_oil', icon: '🫒', externalName: 'Пальмова олія' },
  { internalName: 'tropical_salt', icon: '🐚', externalName: 'Тропічна сіль' },
  { internalName: 'flint', icon: '🔥', externalName: 'Кремінь' },
  { internalName: 'titan_shard', icon: '💎', externalName: 'Осколок Титана' },
  { internalName: 'amber', icon: '💎', externalName: 'бурштин' },
  { internalName: 'wood', icon: '🪵', externalName: 'дерево' },
  { internalName: 'coral_berry', icon: '🪸', externalName: 'Коралова ягода' },
];

describe('extractHaulMeaning', () => {
  // Texts are copied from recorded chat after the addressee is removed.
  test('reads every item a mine trip brought back, the last one before the tool', () => {
    const meaning = extractHaulMeaning(
      "повернувся з шахти! +265💰 | 🪨камінь x4 | 🪱Черв'як x1 | 🫒Пальмова олія x1 | 🐚Тропічна сіль x3 | 🔥Кремінь x1 🪏",
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning.state).toEqual({
      items: [
        { internalName: 'stone', quantity: 4 },
        { internalName: 'worm', quantity: 1 },
        { internalName: 'palm_oil', quantity: 1 },
        { internalName: 'tropical_salt', quantity: 3 },
        { internalName: 'flint', quantity: 1 },
      ],
      malformedSegments: [],
    });
  });

  test('tells shared icons apart by name', () => {
    const meaning = extractHaulMeaning(
      'повернувся з шахти! +94💰 | 💎бурштин x1 | 🪸Коралова ягода x2 🪏',
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning.state.items).toEqual([
      { internalName: 'amber', quantity: 1 },
      { internalName: 'coral_berry', quantity: 2 },
    ]);
  });

  test('a trip without items brings nothing', () => {
    expect(
      extractHaulMeaning('повернувся з галявини! +53💰 🌲', {
        goodsCatalog: GOODS_CATALOG,
      }).state,
    ).toEqual({ items: [], malformedSegments: [] });
  });

  test('keeps goods the catalog does not know as malformed', () => {
    const unknown: string[] = [];
    const meaning = extractHaulMeaning(
      'повернувся з галявини! +89💰 | 🪵дерево x3 | 🦄Ріг x1 🌲',
      {
        goodsCatalog: GOODS_CATALOG,
        onUnknownGoods: (candidate) => unknown.push(candidate.rawSegment),
      },
    );

    expect(meaning.state.items).toEqual([
      { internalName: 'wood', quantity: 3 },
    ]);
    expect(meaning.state.malformedSegments).toEqual(['🦄Ріг x1 🌲']);
    expect(unknown).toEqual(['🦄Ріг x1 🌲']);
  });
});
