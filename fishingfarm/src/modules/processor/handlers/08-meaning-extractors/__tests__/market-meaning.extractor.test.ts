import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { extractMarketMeaning } from '../market-meaning.extractor.js';

const SAMPLE_MARKET_MESSAGE =
  "Базар: 🍄Гриб x47 (540💰)📈 | 🌾Полин x35 (450💰)📈 | 🫐Ягоди x45 (360💰)📈 | 🔥Кремінь x87 (1050💰)📈 | 🪻Лаванда x28 (900💰)📈 | 🌼Ромашка x68 (300💰)📈 | 🧂Морська сіль x33 (2400💰)📈 | 🪷Лотос x14 (4500💰)📈 | 🐚Тропічна сіль x95 (180💰)📈 | 🪸Коралова ягода x53 (300💰)📈 | 🏵️Екзотичний мох x15 (900💰)📈 | 🫒Пальмова олія x25 (480💰)📈 | 🪱Черв'як x18 (180💰)📈 — !купити <назва>";

describe('extractMarketMeaning', () => {
  test('parses market goods from the bot response sample', () => {
    const meaning = extractMarketMeaning(SAMPLE_MARKET_MESSAGE);

    expect(meaning?.objectType).toBe(BotsMessageType.GOODS_AVAILABILITY);
    expect(meaning?.state.malformedSegments).toEqual([]);
    expect(meaning?.state.items).toEqual([
      { name: 'Гриб', quantity: 47, price: 540 },
      { name: 'Полин', quantity: 35, price: 450 },
      { name: 'Ягоди', quantity: 45, price: 360 },
      { name: 'Кремінь', quantity: 87, price: 1050 },
      { name: 'Лаванда', quantity: 28, price: 900 },
      { name: 'Ромашка', quantity: 68, price: 300 },
      { name: 'Морська сіль', quantity: 33, price: 2400 },
      { name: 'Лотос', quantity: 14, price: 4500 },
      { name: 'Тропічна сіль', quantity: 95, price: 180 },
      { name: 'Коралова ягода', quantity: 53, price: 300 },
      { name: 'Екзотичний мох', quantity: 15, price: 900 },
      { name: 'Пальмова олія', quantity: 25, price: 480 },
      { name: "Черв'як", quantity: 18, price: 180 },
    ]);
  });

  test('handles missing visual and trend emojis', () => {
    const meaning = extractMarketMeaning(
      'Базар: Гриб x47 (540💰) | Полин x35 (450💰) — !купити <назва>',
    );

    expect(meaning?.state.items).toEqual([
      { name: 'Гриб', quantity: 47, price: 540 },
      { name: 'Полин', quantity: 35, price: 450 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual([]);
  });

  test('reports malformed segments', () => {
    const meaning = extractMarketMeaning(
      'Базар: 🍄Гриб x47 (540💰)📈 | без кількості | Полин x35 (450💰)',
    );

    expect(meaning?.state.items).toEqual([
      { name: 'Гриб', quantity: 47, price: 540 },
      { name: 'Полин', quantity: 35, price: 450 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual(['без кількості']);
  });

  test('ignores non-market messages', () => {
    expect(extractMarketMeaning('Інше повідомлення')).toBeNull();
  });
});
