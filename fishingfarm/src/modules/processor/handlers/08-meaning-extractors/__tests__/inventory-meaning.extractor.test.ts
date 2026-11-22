import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import type { GoodsCatalogEntry } from '../goods-catalog-resolver.js';
import { extractInventoryMeaning } from '../inventory-meaning.extractor.js';

const SAMPLE_INVENTORY_MESSAGE =
  "(157/270): 🧅Цибуля x4 | 🥕Морква x10 | 🧂Морська сіль x24 | 🥜Насіння часнику x15 | 🫑Насіння перцю x18 | 🫛Насіння цибулі x3 | 🥒Насіння гарбуза x12 | 🍅Помідор x4 | 🧄Часник x6 | 🥔Картопля x4 | 🌶️Перець x6 | 🫘Насіння картоплі x4 | 🔥Кремінь x10 | 🌱Насіння моркви x5 | 🌾Полин x11 | 🌼Ромашка x9 | 🫐Ягоди x5 | 🪷Лотос x2 | 🪱Черв'як x3 | 🎃Гарбуз x2";

const GOODS_CATALOG: GoodsCatalogEntry[] = [
  { internalName: 'onion', icon: '🧅', externalName: 'Цибуля' },
  { internalName: 'carrot', icon: '🥕', externalName: 'Морква' },
  { internalName: 'sea_salt', icon: '🧂', externalName: 'Морська сіль' },
  { internalName: 'garlic_seed', icon: '🥜', externalName: 'Насіння часнику' },
  { internalName: 'pepper_seed', icon: '🫑', externalName: 'Насіння перцю' },
  { internalName: 'onion_seed', icon: '🫛', externalName: 'Насіння цибулі' },
  { internalName: 'pumpkin_seed', icon: '🥒', externalName: 'Насіння гарбуза' },
  { internalName: 'tomato', icon: '🍅', externalName: 'Помідор' },
  { internalName: 'garlic', icon: '🧄', externalName: 'Часник' },
  { internalName: 'potato', icon: '🥔', externalName: 'Картопля' },
  { internalName: 'pepper', icon: '🌶️', externalName: 'Перець' },
  { internalName: 'potato_seed', icon: '🫘', externalName: 'Насіння картоплі' },
  { internalName: 'flint', icon: '🔥', externalName: 'Кремінь' },
  { internalName: 'carrot_seed', icon: '🌱', externalName: 'Насіння моркви' },
  { internalName: 'wormwood', icon: '🌾', externalName: 'Полин' },
  { internalName: 'chamomile', icon: '🌼', externalName: 'Ромашка' },
  { internalName: 'berries', icon: '🫐', externalName: 'Ягоди' },
  { internalName: 'lotus', icon: '🪷', externalName: 'Лотос' },
  { internalName: 'worm', icon: '🪱', externalName: "Черв'як" },
  { internalName: 'pumpkin', icon: '🎃', externalName: 'Гарбуз' },
];

describe('extractInventoryMeaning', () => {
  test('reads an empty inventory as no items, not as a malformed one', () => {
    const meaning = extractInventoryMeaning(
      '🎒 @linenmornings (0/54): порожній',
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning?.state).toEqual({
      capacity: { used: 0, total: 54 },
      items: [],
      malformedSegments: [],
    });
  });

  test('parses inventory goods from the bot response sample', () => {
    const meaning = extractInventoryMeaning(SAMPLE_INVENTORY_MESSAGE, {
      goodsCatalog: GOODS_CATALOG,
    });

    expect(meaning?.objectType).toBe(BotsMessageType.INVENTORY);
    expect(meaning?.state.capacity).toEqual({ used: 157, total: 270 });
    expect(meaning?.state.malformedSegments).toEqual([]);
    expect(meaning?.state.items).toEqual([
      { internalName: 'onion', quantity: 4 },
      { internalName: 'carrot', quantity: 10 },
      { internalName: 'sea_salt', quantity: 24 },
      { internalName: 'garlic_seed', quantity: 15 },
      { internalName: 'pepper_seed', quantity: 18 },
      { internalName: 'onion_seed', quantity: 3 },
      { internalName: 'pumpkin_seed', quantity: 12 },
      { internalName: 'tomato', quantity: 4 },
      { internalName: 'garlic', quantity: 6 },
      { internalName: 'potato', quantity: 4 },
      { internalName: 'pepper', quantity: 6 },
      { internalName: 'potato_seed', quantity: 4 },
      { internalName: 'flint', quantity: 10 },
      { internalName: 'carrot_seed', quantity: 5 },
      { internalName: 'wormwood', quantity: 11 },
      { internalName: 'chamomile', quantity: 9 },
      { internalName: 'berries', quantity: 5 },
      { internalName: 'lotus', quantity: 2 },
      { internalName: 'worm', quantity: 3 },
      { internalName: 'pumpkin', quantity: 2 },
    ]);
  });

  test('handles items without visual emojis and reports malformed segments', () => {
    const meaning = extractInventoryMeaning(
      '(2/10): Цибуля x4 | без кількості | Морква x10',
      { goodsCatalog: GOODS_CATALOG },
    );

    expect(meaning?.state.items).toEqual([
      { internalName: 'onion', quantity: 4 },
      { internalName: 'carrot', quantity: 10 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual(['без кількості']);
  });

  test('resolves emoji-only inventory items by icon', () => {
    const meaning = extractInventoryMeaning('(2/10): 🧅 x4', {
      goodsCatalog: GOODS_CATALOG,
    });

    expect(meaning?.state.items).toEqual([
      { internalName: 'onion', quantity: 4 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual([]);
  });

  test('parses compact emoji and quantity inventory items', () => {
    const meaning = extractInventoryMeaning('(216/216): 🧅8 🥕8 🫐12', {
      goodsCatalog: GOODS_CATALOG,
    });

    expect(meaning?.state.capacity).toEqual({ used: 216, total: 216 });
    expect(meaning?.state.items).toEqual([
      { internalName: 'onion', quantity: 8 },
      { internalName: 'carrot', quantity: 8 },
      { internalName: 'berries', quantity: 12 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual([]);
  });

  test('uses catalog order fallback for duplicate emoji without text', () => {
    const meaning = extractInventoryMeaning('(2/10): 🧪 x4', {
      goodsCatalog: [
        { internalName: 'alpha', icon: '🧪', externalName: 'Альфа' },
        { internalName: 'beta', icon: '🧪', externalName: 'Бета' },
      ],
    });

    expect(meaning?.state.items).toEqual([
      { internalName: 'alpha', quantity: 4 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual([]);
  });

  test('reports unknown catalog items as malformed and candidates', () => {
    const candidates: unknown[] = [];
    const meaning = extractInventoryMeaning('(2/10): 🧪 x4', {
      goodsCatalog: GOODS_CATALOG,
      onUnknownGoods: (candidate) => candidates.push(candidate),
    });

    expect(meaning?.state.items).toEqual([]);
    expect(meaning?.state.malformedSegments).toEqual(['🧪 x4']);
    expect(candidates).toEqual([
      {
        icon: '🧪',
        externalName: null,
        rawSegment: '🧪 x4',
      },
    ]);
  });

  test('leaves the space unknown when the reply does not say it', () => {
    const meaning = extractInventoryMeaning(': 🧅8 🥕8', {
      goodsCatalog: GOODS_CATALOG,
    });

    expect(meaning?.state.capacity).toBeNull();
  });

  test('ignores messages without inventory details', () => {
    expect(extractInventoryMeaning('інше повідомлення')).toBeNull();
  });
});
