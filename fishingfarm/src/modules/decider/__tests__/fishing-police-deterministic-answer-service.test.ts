import { describe, expect, test } from 'bun:test';

import { FishingPoliceDeterministicAnswerService } from '../police-question/fishing-police-deterministic-answer-service.js';

describe('FishingPoliceDeterministicAnswerService', (): void => {
  test('counts fish only in the requested puzzle subject', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, порахуй рибок! Скільки 🐟 тут: 🐟🦀🐟🐸🐟 ? Відповідь: !<число>',
      ),
    ).resolves.toEqual({
      answer: '!3',
      puzzleType: 'fish-count',
    });
  });

  test('returns option number for known missing-letter puzzles', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        'яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а Відповідь: !<номер>',
      ),
    ).resolves.toEqual({
      answer: '!4',
      puzzleType: 'missing-letter',
    });
  });

  test('answers the observed crucian carp missing-letter puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, яка буква пропущена: «КА_АСЬ»? 1)р 2)т 3)л 4)н 5)м Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!1',
      puzzleType: 'missing-letter',
    });
  });

  test('returns known unscrambled words', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        'перевірка кмітливості! Розбери слово «акщу» — які букви переплутані? Відповідь: !<слово>',
      ),
    ).resolves.toEqual({
      answer: '!щука',
      puzzleType: 'unscramble',
    });
  });

  test('prefers the observed answer for ambiguous unscramble puzzles', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, перевірка кмітливості! Розбери слово «аиркб» — які букви переплутані? Відповідь: !<слово> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!рибак',
      puzzleType: 'unscramble',
    });
  });

  test('answers the observed anchor unscramble puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, перевірка кмітливості! Розбери слово «яірк» — які букви переплутані? Відповідь: !<слово> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!якір',
      puzzleType: 'unscramble',
    });
  });

  test.each([
    ['ротесе', '!осетер'],
    ['теесор', '!осетер'],
  ])(
    'answers new sturgeon unscramble puzzle %s',
    async (scrambled, answer): Promise<void> => {
      const service = new FishingPoliceDeterministicAnswerService();

      await expect(
        service.answer(
          `перевірка кмітливості! Розбери слово «${scrambled}» — які букви переплутані? Відповідь: !<слово>`,
        ),
      ).resolves.toEqual({
        answer,
        puzzleType: 'unscramble',
      });
    },
  );

  test('computes observed arithmetic templates exactly', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        'адмірал Осетров перевіряє мозок: (4 плюс 5) помножити на 3? Відповідь: !<число>',
      ),
    ).resolves.toEqual({
      answer: '!27',
      puzzleType: 'arithmetic',
    });
  });

  test('returns option number for observed category exclusion puzzles', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        'тест! Що НЕ планета: 1)Земля 2)Уран 3)Нептун 4)Меркурій 5)Табуретка? Відповідь: !<номер>',
      ),
    ).resolves.toEqual({
      answer: '!5',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed animal category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ тварина: 1)Лисиця 2)Заєць 3)Ведмідь 4)Вовк 5)Лампа? Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!5',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed color category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ колір: 1)Білий 2)Ложка 3)Чорний 4)Сірий 5)Рожевий? Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!2',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed flying category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ літає: 1)Голуб 2)Горобець 3)Камінь 4)Ворона 5)Орел? Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!3',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed clothing category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ одяг: 1)Пальто 2)Светр 3)Футболка 4)Каструля 5)Шарф? Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!4',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed domestic animal category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ тварина: 1)Кіт 2)Собака 3)Корова 4)Кінь 5)Стіл? Відповідь: !<номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!5',
      puzzleType: 'category-exclusion',
    });
  });

  test('answers the observed woodland animal category exclusion puzzle', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        '🚔🐟 @gazdazubb, тест! Що НЕ тварина:\n1) Олень 2)Їжак 3)Хомʼяк 4)Білка\n5)Праска? Відповідь: !«номер> (3 хв)',
      ),
    ).resolves.toEqual({
      answer: '!5',
      puzzleType: 'category-exclusion',
    });
  });

  test.each([
    [
      'тест! Що НЕ інструмент: 1)Скрипка 2)Флейта 3)Барабан 4)Гітара 5)Подушка? Відповідь: !<номер>',
      '!5',
    ],
    [
      'тест! Що НЕ фрукт: 1)Банан 2)Молоток 3)Апельсин 4)Груша 5)Яблуко? Відповідь: !<номер>',
      '!2',
    ],
    [
      'тест! Що зазвичай НЕ ГАРЯЧЕ: 1)Чай 2)Кава 3)Борщ 4)Суп 5)Сніг? Відповідь: !<номер>',
      '!5',
    ],
    [
      "тест! Що НЕ тварина: 1)Олень 2)Їжак 3)Хом'як 4)Білка 5)Праска? Відповідь: !<номер>",
      '!5',
    ],
    [
      'тест! Що НЕ планета: 1)Юпітер 2)Сатурн 3)Марс 4)Борщ 5)Венера? Відповідь: !<номер>',
      '!4',
    ],
    [
      '🚔🐟 @gazdazubb, тест! Що НЕ пора року: 1)Осінь 2)Літо 3)Весна 4)Вилка 5)Зима? Відповідь: !<номер> (3 хв)',
      '!4',
    ],
  ])(
    'answers new category exclusion puzzle',
    async (question, answer): Promise<void> => {
      const service = new FishingPoliceDeterministicAnswerService();

      await expect(service.answer(question)).resolves.toEqual({
        answer,
        puzzleType: 'category-exclusion',
      });
    },
  );

  test('returns option number for narrow generic multiple-choice puzzles', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(
      service.answer(
        'обери рибу: 1)Стілець 2)Щука 3)Камінь Відповідь: !<номер>',
      ),
    ).resolves.toEqual({
      answer: '!2',
      puzzleType: 'generic-multiple-choice',
    });
  });

  test('ignores unknown puzzle shapes', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService();

    await expect(service.answer('невідомий тип загадки')).resolves.toBe(null);
  });

  test('runs resolvers through Promise.all and chooses the most popular answer', async (): Promise<void> => {
    const callOrder: string[] = [];
    const service = new FishingPoliceDeterministicAnswerService([
      {
        puzzleType: 'first',
        async resolve(): Promise<{ answer: string; puzzleType: string }> {
          callOrder.push('first');
          return { answer: '1', puzzleType: 'first' };
        },
      },
      {
        puzzleType: 'second',
        async resolve(): Promise<{ answer: string; puzzleType: string }> {
          callOrder.push('second');
          return { answer: '2', puzzleType: 'second' };
        },
      },
      {
        puzzleType: 'third',
        async resolve(): Promise<{ answer: string; puzzleType: string }> {
          callOrder.push('third');
          return { answer: '2', puzzleType: 'third' };
        },
      },
      {
        puzzleType: 'null',
        async resolve(): Promise<{ answer: null; puzzleType: string }> {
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

  test('uses priority as a tie-breaker and skips rejected answers', async (): Promise<void> => {
    const service = new FishingPoliceDeterministicAnswerService([
      {
        puzzleType: 'first',
        resolve(): { answer: string; puzzleType: string } {
          return { answer: '1', puzzleType: 'first' };
        },
      },
      {
        puzzleType: 'second',
        resolve(): { answer: string; puzzleType: string } {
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
