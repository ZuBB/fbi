import { describe, expect, test } from 'bun:test';

import { ExpeditionId } from '../../../../../shared/protocol/expeditions.js';
import { CATALOG_GOODS } from '../../../../../shared/protocol/goods-catalog.js';
import {
  extractExpeditionLootMeaning,
  extractLevelGoodsMeaning,
} from '../expedition-meaning.extractor.js';
import type {
  GoodsCatalogEntry,
  UnknownGoodsCatalogCandidate,
} from '../goods-catalog-resolver.js';

const GOODS_CATALOG: GoodsCatalogEntry[] = CATALOG_GOODS.map((good) => ({
  internalName: good.id,
  icon: good.icon,
  externalName: good.title,
}));
const OPTIONS = { goodsCatalog: GOODS_CATALOG };

// Texts are copied from recorded chat after the marker and addressee are removed.
describe('extractExpeditionLootMeaning', () => {
  test('reads every item, names with spaces and no space before the count', () => {
    const meaning = extractExpeditionLootMeaning(
      "експедиція до Руїни завершена! Здобич: 🏺Артефакт руїнx1 🪙Стародавня монетаx2 📜Містичний сувійx1 🗿Кам'яна табличкаx2",
      OPTIONS,
    );

    expect(meaning?.state).toEqual({
      expedition: ExpeditionId.Ruins,
      items: [
        { internalName: 'ruins_artifact', quantity: 1 },
        { internalName: 'ancient_coin', quantity: 2 },
        { internalName: 'mystic_scroll', quantity: 1 },
        { internalName: 'stone_tablet', quantity: 2 },
      ],
      voided: false,
      malformedSegments: [],
    });
  });

  test('tells goods apart by name when the game shows another icon', () => {
    const meaning = extractExpeditionLootMeaning(
      'експедиція до Печери завершена! Здобич: 🪨Сталактитx2 🍄Світний грибx2 🦇Крило кажанаx1 💧Підземна водаx1',
      OPTIONS,
    );

    expect(meaning?.state.items).toEqual([
      { internalName: 'stalactite', quantity: 2 },
      { internalName: 'glowing_mushroom', quantity: 2 },
      { internalName: 'bat_wing', quantity: 1 },
      { internalName: 'underground_water', quantity: 1 },
    ]);
  });

  test('reads an empty haul as no items', () => {
    const meaning = extractExpeditionLootMeaning(
      'експедиція до Печери завершена! Здобич: нічого 😔',
      OPTIONS,
    );

    expect(meaning?.state).toEqual({
      expedition: ExpeditionId.Caves,
      items: [],
      voided: false,
      malformedSegments: [],
    });
  });

  test('marks loot lost to a full inventory', () => {
    const meaning = extractExpeditionLootMeaning(
      'експедиція до Руїни завершена! Здобич: нічого 😔 | 🎒 Інвентар повний!',
      OPTIONS,
    );

    expect(meaning?.state).toMatchObject({ items: [], voided: true });
  });

  test('reports goods the catalog does not know', () => {
    const candidates: UnknownGoodsCatalogCandidate[] = [];
    const meaning = extractExpeditionLootMeaning(
      'експедиція до Безодня завершена! Здобич: 🔮Кристал Безодніx1',
      {
        ...OPTIONS,
        onUnknownGoods: (candidate): number => candidates.push(candidate),
      },
    );

    expect(meaning?.state).toMatchObject({
      expedition: ExpeditionId.Abyss,
      items: [],
      malformedSegments: ['🔮Кристал Безодніx1'],
    });
    expect(candidates).toHaveLength(1);
  });

  test('ignores other replies', () => {
    expect(
      extractExpeditionLootMeaning(
        'експедиція до Руїни завершена! Напиши !експедиція забрати щоб отримати лут 🎒',
        OPTIONS,
      ),
    ).toBeNull();
  });
});

describe('extractLevelGoodsMeaning', () => {
  test('reads what each good has and needs', () => {
    const meaning = extractLevelGoodsMeaning(
      'рівень 15 потребує: 💥Вулканічне ядро: 2/1✅ | 🏺Артефакт руїн: 0/1❌ | 💠Печерний діамант: 0/1❌ | 💎Кристал Джунглів: 2/1✅',
      OPTIONS,
    );

    expect(meaning?.state).toEqual({
      level: 15,
      xp: null,
      goods: [
        { internalName: 'volcanic_core', have: 2, need: 1 },
        { internalName: 'ruins_artifact', have: 0, need: 1 },
        { internalName: 'cave_diamond', have: 0, need: 1 },
        { internalName: 'jungle_crystal', have: 2, need: 1 },
      ],
      malformedSegments: [],
    });
  });

  // Recorded 2026-11-19: the XP part comes first, and only while it is short.
  test('reads the XP still short, without taking it for a good', () => {
    const unknown: unknown[] = [];
    const meaning = extractLevelGoodsMeaning(
      'рівень 11 потребує: XP: 50,209/58,000 | 💎Кристал Джунглів: 0/3❌',
      { ...OPTIONS, onUnknownGoods: (candidate) => unknown.push(candidate) },
    );

    expect(meaning?.state).toEqual({
      level: 11,
      xp: { have: 50_209, need: 58_000 },
      goods: [{ internalName: 'jungle_crystal', have: 0, need: 3 }],
      malformedSegments: [],
    });
    expect(unknown).toEqual([]);
  });

  test('ignores other replies', () => {
    expect(extractLevelGoodsMeaning('рівень підвищено!', OPTIONS)).toBeNull();
  });
});
