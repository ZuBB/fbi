import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { extractMarketMeaning } from '../market-meaning.extractor.js';
import type { GoodsCatalogEntry } from '../goods-catalog-resolver.js';

const SAMPLE_MARKET_MESSAGE =
  "Базар: 🍄Гриб x47 (540💰)📈 | 🌾Полин x35 (450💰)📈 | 🫐Ягоди x45 (360💰)📈 | 🔥Кремінь x87 (1050💰)📈 | 🪻Лаванда x28 (900💰)📈 | 🌼Ромашка x68 (300💰)📈 | 🧂Морська сіль x33 (2400💰)📈 | 🪷Лотос x14 (4500💰)📈 | 🐚Тропічна сіль x95 (180💰)📈 | 🪸Коралова ягода x53 (300💰)📈 | 🏵️Екзотичний мох x15 (900💰)📈 | 🫒Пальмова олія x25 (480💰)📈 | 🪱Черв'як x18 (180💰)📈 — !купити <назва>";

const GOODS_CATALOG: GoodsCatalogEntry[] = [
  { internalName: 'mushroom', icon: '🍄', externalName: 'Гриб' },
  { internalName: 'wormwood', icon: '🌾', externalName: 'Полин' },
  { internalName: 'berries', icon: '🫐', externalName: 'Ягоди' },
  { internalName: 'flint', icon: '🔥', externalName: 'Кремінь' },
  { internalName: 'lavender', icon: '🪻', externalName: 'Лаванда' },
  { internalName: 'chamomile', icon: '🌼', externalName: 'Ромашка' },
  { internalName: 'sea_salt', icon: '🧂', externalName: 'Морська сіль' },
  { internalName: 'lotus', icon: '🪷', externalName: 'Лотос' },
  { internalName: 'tropical_salt', icon: '🐚', externalName: 'Тропічна сіль' },
  { internalName: 'coral_berry', icon: '🪸', externalName: 'Коралова ягода' },
  { internalName: 'exotic_moss', icon: '🏵️', externalName: 'Екзотичний мох' },
  { internalName: 'palm_oil', icon: '🫒', externalName: 'Пальмова олія' },
  { internalName: 'worm', icon: '🪱', externalName: "Черв'як" },
];

describe('extractMarketMeaning', () => {
  test('parses market goods from the bot response sample', () => {
    const meaning = extractMarketMeaning(SAMPLE_MARKET_MESSAGE, {
      goodsCatalog: GOODS_CATALOG,
    });

    expect(meaning?.objectType).toBe(BotsMessageType.GOODS_AVAILABILITY);
    expect(meaning?.state.malformedSegments).toEqual([]);
    expect(meaning?.state.items).toEqual([
      { internalName: 'mushroom', quantity: 47, price: 540 },
      { internalName: 'wormwood', quantity: 35, price: 450 },
      { internalName: 'berries', quantity: 45, price: 360 },
      { internalName: 'flint', quantity: 87, price: 1050 },
      { internalName: 'lavender', quantity: 28, price: 900 },
      { internalName: 'chamomile', quantity: 68, price: 300 },
      { internalName: 'sea_salt', quantity: 33, price: 2400 },
      { internalName: 'lotus', quantity: 14, price: 4500 },
      { internalName: 'tropical_salt', quantity: 95, price: 180 },
      { internalName: 'coral_berry', quantity: 53, price: 300 },
      { internalName: 'exotic_moss', quantity: 15, price: 900 },
      { internalName: 'palm_oil', quantity: 25, price: 480 },
      { internalName: 'worm', quantity: 18, price: 180 },
    ]);
  });

  test('handles missing visual and trend emojis', () => {
    const meaning = extractMarketMeaning(
      'Базар: Гриб x47 (540💰) | Полин x35 (450💰) — !купити <назва>',
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning?.state.items).toEqual([
      { internalName: 'mushroom', quantity: 47, price: 540 },
      { internalName: 'wormwood', quantity: 35, price: 450 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual([]);
  });

  test('uses icon and external name to distinguish shared icons', () => {
    const catalog: GoodsCatalogEntry[] = [
      { internalName: 'small_fish', icon: '🐟', externalName: 'Мала риба' },
      { internalName: 'big_fish', icon: '🐟', externalName: 'Велика риба' },
    ];

    const meaning = extractMarketMeaning(
      'Базар: 🐟Велика риба x2 (100💰)',
      { goodsCatalog: catalog },
    );

    expect(meaning?.state.items).toEqual([
      { internalName: 'big_fish', quantity: 2, price: 100 },
    ]);
  });

  test('reports malformed segments', () => {
    const meaning = extractMarketMeaning(
      'Базар: 🍄Гриб x47 (540💰)📈 | без кількості | Полин x35 (450💰)',
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning?.state.items).toEqual([
      { internalName: 'mushroom', quantity: 47, price: 540 },
      { internalName: 'wormwood', quantity: 35, price: 450 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual(['без кількості']);
  });

  test('ignores non-market messages', () => {
    expect(extractMarketMeaning('Інше повідомлення')).toBeNull();
  });
});
