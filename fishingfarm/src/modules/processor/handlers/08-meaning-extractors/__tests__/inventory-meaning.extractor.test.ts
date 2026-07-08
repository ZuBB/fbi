import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { extractInventoryMeaning } from '../inventory-meaning.extractor.js';

const SAMPLE_INVENTORY_MESSAGE =
  "(157/270): 🧅Цибуля x4 | 🥕Морква x10 | 🧂Морська сіль x24 | 🥜Насіння часнику x15 | 🫑Насіння перцю x18 | 🫛Насіння цибулі x3 | 🥒Насіння гарбуза x12 | 🍅Помідор x4 | 🧄Часник x6 | 🥔Картопля x4 | 🌶️Перець x6 | 🫘Насіння картоплі x4 | 🔥Кремінь x10 | 🌱Насіння моркви x5 | 🌾Полин x11 | 🌼Ромашка x9 | 🫐Ягоди x5 | 🪷Лотос x2 | 🪱Черв'як x3 | 🎃Гарбуз x2";

describe('extractInventoryMeaning', () => {
  test('parses inventory goods from the bot response sample', () => {
    const meaning = extractInventoryMeaning(SAMPLE_INVENTORY_MESSAGE);

    expect(meaning?.objectType).toBe(BotsMessageType.INVENTORY);
    expect(meaning?.state.capacity).toEqual({ used: 157, total: 270 });
    expect(meaning?.state.malformedSegments).toEqual([]);
    expect(meaning?.state.items).toEqual([
      { name: 'Цибуля', quantity: 4 },
      { name: 'Морква', quantity: 10 },
      { name: 'Морська сіль', quantity: 24 },
      { name: 'Насіння часнику', quantity: 15 },
      { name: 'Насіння перцю', quantity: 18 },
      { name: 'Насіння цибулі', quantity: 3 },
      { name: 'Насіння гарбуза', quantity: 12 },
      { name: 'Помідор', quantity: 4 },
      { name: 'Часник', quantity: 6 },
      { name: 'Картопля', quantity: 4 },
      { name: 'Перець', quantity: 6 },
      { name: 'Насіння картоплі', quantity: 4 },
      { name: 'Кремінь', quantity: 10 },
      { name: 'Насіння моркви', quantity: 5 },
      { name: 'Полин', quantity: 11 },
      { name: 'Ромашка', quantity: 9 },
      { name: 'Ягоди', quantity: 5 },
      { name: 'Лотос', quantity: 2 },
      { name: "Черв'як", quantity: 3 },
      { name: 'Гарбуз', quantity: 2 },
    ]);
  });

  test('handles items without visual emojis and reports malformed segments', () => {
    const meaning = extractInventoryMeaning(
      '(2/10): Цибуля x4 | без кількості | Морква x10',
    );

    expect(meaning?.state.items).toEqual([
      { name: 'Цибуля', quantity: 4 },
      { name: 'Морква', quantity: 10 },
    ]);
    expect(meaning?.state.malformedSegments).toEqual(['без кількості']);
  });

  test('ignores messages without inventory details', () => {
    expect(extractInventoryMeaning('інше повідомлення')).toBeNull();
  });
});
