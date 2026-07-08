import { describe, expect, test } from 'bun:test';

import { FishingPoliceDeterministicAnswerService } from '../fishing-police-deterministic-answer-service.js';

describe('FishingPoliceDeterministicAnswerService', () => {
  test('counts fish only in the requested puzzle subject', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      '🚔🐟 @gazdazubb, порахуй рибок! Скільки 🐟 тут: 🐟🦀🐟🐸🐟 ? Відповідь: !<число>',
    )).resolves.toEqual({
      answer: '!3',
      puzzleType: 'fish-count',
    });
  });

  test('returns option number for known missing-letter puzzles', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      'яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер>',
    )).resolves.toEqual({
      answer: '!4',
      puzzleType: 'missing-letter',
    });
  });

  test('returns known unscrambled words', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      'перевірка кмітливості! Розбери слово «акщу» — які букви переплутані? Відповідь: !<слово>',
    )).resolves.toEqual({
      answer: '!щука',
      puzzleType: 'unscramble',
    });
  });

  test('prefers the observed answer for ambiguous unscramble puzzles', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      '🚔🐟 @gazdazubb, перевірка кмітливості! Розбери слово «аиркб» — які букви переплутані? Відповідь: !<слово> (3 хв)',
    )).resolves.toEqual({
      answer: '!рибак',
      puzzleType: 'unscramble',
    });
  });

  test('computes observed arithmetic templates exactly', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      'адмірал Осетров перевіряє мозок: (4 плюс 5) помножити на 3? Відповідь: !<число>',
    )).resolves.toEqual({
      answer: '!27',
      puzzleType: 'arithmetic',
    });
  });

  test('returns option number for observed category exclusion puzzles', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      'тест! Що НЕ планета: 1)Земля 2)Уран 3)Нептун 4)Меркурій 5)Табуретка? Відповідь: !<номер>',
    )).resolves.toEqual({
      answer: '!5',
      puzzleType: 'category-exclusion',
    });
  });

  test('returns option number for narrow generic multiple-choice puzzles', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer(
      'обери рибу: 1)Стілець 2)Щука 3)Камінь Відповідь: !<номер>',
    )).resolves.toEqual({
      answer: '!2',
      puzzleType: 'generic-multiple-choice',
    });
  });

  test('ignores unknown puzzle shapes', async () => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer('невідомий тип загадки')).resolves.toBe(null);
  });

  test('runs resolvers through Promise.all and chooses the most popular answer', async () => {
    const callOrder: string[] = [];
    const service = new FishingPoliceDeterministicAnswerService([
      {
        puzzleType: 'first',
        async resolve() {
          callOrder.push('first');
          return { answer: '1', puzzleType: 'first' };
        },
      },
      {
        puzzleType: 'second',
        async resolve() {
          callOrder.push('second');
          return { answer: '2', puzzleType: 'second' };
        },
      },
      {
        puzzleType: 'third',
        async resolve() {
          callOrder.push('third');
          return { answer: '2', puzzleType: 'third' };
        },
      },
      {
        puzzleType: 'null',
        async resolve() {
          callOrder.push('null');
          return { answer: null, puzzleType: 'null' };
        },
      },
    ]);

    await expect(service.answer('anything')).resolves.toEqual({
      answer: '!2',
      puzzleType: 'second',
    });
    expect(callOrder).toEqual(['first', 'second', 'third', 'null']);
  });

  test('uses priority as a tie-breaker and skips rejected answers', async () => {
    const service = new FishingPoliceDeterministicAnswerService([
      {
        puzzleType: 'first',
        resolve() {
          return { answer: '1', puzzleType: 'first' };
        },
      },
      {
        puzzleType: 'second',
        resolve() {
          return { answer: '2', puzzleType: 'second' };
        },
      },
    ]);

    await expect(service.answer('anything')).resolves.toEqual({
      answer: '!1',
      puzzleType: 'first',
    });
    await expect(service.answer('anything', ['!1'])).resolves.toEqual({
      answer: '!2',
      puzzleType: 'second',
    });
  });
});
