import { normalizeOptionValue, parseOptions } from './options.js';
import type { FishingPoliceResolver } from './types.js';

const FISHING_WORDS = new Set([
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
  'whale',
  'риба',
  'fish',
]);
const MINIMUM_OPTION_COUNT = 2;

export const genericMultipleChoiceResolver: FishingPoliceResolver = {
  puzzleType: 'generic-multiple-choice',
  resolve(question) {
    const options = parseOptions(question);
    if (
      options.length < MINIMUM_OPTION_COUNT ||
      !/риба|риб|fish/iu.test(question)
    )
      return { answer: null, puzzleType: this.puzzleType };

    const fishingOptions = options.filter((candidate) =>
      FISHING_WORDS.has(normalizeOptionValue(candidate.value)),
    );
    return {
      answer: fishingOptions.length === 1 ? fishingOptions[0].index : null,
      puzzleType: this.puzzleType,
    };
  },
};
