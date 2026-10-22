import type { FishingPoliceResolver } from './types.js';

const UK_UA_VALUE = 'uk-UA';

const QUOTED_WORD_REGEX = /«([^»]+)»/u;
const WORDS = [
  'щука',
  'вудка',
  'сазан',
  'човен',
  'лящ',
  'окунь',
  'форель',
  'карась',
  'налим',
  'рибак',
  'якір',
  'краб',
  'краби',
  'сом',
  'вугор',
  'судак',
  'бичок',
  'осетер',
  'whale',
];
const sortedLetters = (value: string): string => {
  return Array.from(value.toLocaleLowerCase(UK_UA_VALUE)).toSorted().join('');
};

export const unscrambleResolver: FishingPoliceResolver = {
  puzzleType: 'unscramble',
  resolve(question) {
    if (!/розбери слово|unscramble the letters/iu.test(question))
      return { answer: null, puzzleType: this.puzzleType };

    const scrambled = question.match(QUOTED_WORD_REGEX)?.[1];
    const answer = scrambled
      ? WORDS.find(
          (candidate): boolean =>
            sortedLetters(candidate) === sortedLetters(scrambled),
        )
      : undefined;

    return { answer: answer ?? null, puzzleType: this.puzzleType };
  },
};
