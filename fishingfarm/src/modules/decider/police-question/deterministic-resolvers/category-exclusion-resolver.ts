import { normalizeOptionValue, parseOptions } from './options.js';
import type { FishingPoliceResolver } from './types.js';

const EXCLUSION_WORDS = new Set([
  'табуретка',
  'soup',
  'цегла',
  'цвях',
  'стілець',
  'сокира',
  'ключ',
  'дах',
  'мітла',
  'лампа',
  'ложка',
  'камінь',
  'каструля',
  'праска',
  'стіл',
  'подушка',
  'молоток',
  'сніг',
  'борщ',
  'вилка',
]);
const EXCLUSION_BY_HEADING = new Map([
  ['інструмент', 'подушка'],
  ['фрукт', 'молоток'],
  ['гаряче', 'сніг'],
  ['тварина', 'праска'],
  ['планета', 'борщ'],
  ['пора року', 'вилка'],
]);

export const categoryExclusionResolver: FishingPoliceResolver = {
  puzzleType: 'category-exclusion',
  resolve(question) {
    if (!/що[^:?!]*\sне(?:\s|:)|what is not/iu.test(question))
      return { answer: null, puzzleType: this.puzzleType };

    const normalizedQuestion = question.toLocaleLowerCase('uk-UA');
    const expected = [...EXCLUSION_BY_HEADING].find(([heading]) =>
      normalizedQuestion.includes(heading),
    )?.[1];
    const options = parseOptions(question);
    const option =
      (expected
        ? options.find((item) => normalizeOptionValue(item.value) === expected)
        : undefined) ??
      options.find((item) =>
        EXCLUSION_WORDS.has(normalizeOptionValue(item.value)),
      );

    return { answer: option?.index ?? null, puzzleType: this.puzzleType };
  },
};
