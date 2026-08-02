import type { FishingPoliceResolver } from './types.js';

const FISH_COUNT_REGEXES = [
  /порахуй рибок!.*?тут:\s*(.*?)\s*\?/iu,
  /count the fish!.*?here:\s*(.*?)\s*\?/iu,
];

export const fishCountResolver: FishingPoliceResolver = {
  puzzleType: 'fish-count',
  resolve(question) {
    const match = FISH_COUNT_REGEXES.map((regex): RegExpMatchArray | null =>
      question.match(regex),
    ).find((value): boolean => value !== null);

    return {
      answer: match
        ? String([...(match[1] ?? '').matchAll(/🐟/gu)].length)
        : null,
      puzzleType: this.puzzleType,
    };
  },
};
