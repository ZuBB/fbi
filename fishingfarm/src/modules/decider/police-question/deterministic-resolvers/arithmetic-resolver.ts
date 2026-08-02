import type { FishingPoliceResolver } from './types.js';

const PATTERNS: Array<{
  regex: RegExp;
  solve(match: RegExpMatchArray): number;
}> = [
  {
    regex: /\((\d+)\s+плюс\s+(\d+)\)\s+помножити\s+на\s+(\d+)/iu,
    solve: (m) => (Number(m[1]) + Number(m[2])) * Number(m[3]),
  },
  {
    regex: /(\d+)\s+помножити\s+на\s+(\d+),?\s+і\s+відняти\s+(\d+)/iu,
    solve: (m) => Number(m[1]) * Number(m[2]) - Number(m[3]),
  },
  {
    regex: /(\d+)\s+додати\s+(\d+),?\s+і\s+помножити\s+на\s+(\d+)/iu,
    solve: (m) => (Number(m[1]) + Number(m[2])) * Number(m[3]),
  },
  {
    regex: /яке\s+добуток\s+(\d+)\s+і\s+(\d+)/iu,
    solve: (m) => Number(m[1]) * Number(m[2]),
  },
  {
    regex: /скільки\s+буде\s+(\d+)\s+помножити\s+на\s+(\d+)/iu,
    solve: (m) => Number(m[1]) * Number(m[2]),
  },
  {
    regex: /помножте\s+(\d+)\s+на\s+(\d+)/iu,
    solve: (m) => Number(m[1]) * Number(m[2]),
  },
  {
    regex: /(\d+)\s+разів\s+по\s+(\d+)/iu,
    solve: (m) => Number(m[1]) * Number(m[2]),
  },
  {
    regex: /додайте\s+(\d+)\s+до\s+(\d+)/iu,
    solve: (m) => Number(m[2]) + Number(m[1]),
  },
  {
    regex: /яка\s+сума\s+(\d+)\s+і\s+(\d+)/iu,
    solve: (m) => Number(m[1]) + Number(m[2]),
  },
  {
    regex: /скільки\s+буде\s+(\d+)\s+додати\s+(\d+)/iu,
    solve: (m) => Number(m[1]) + Number(m[2]),
  },
  {
    regex: /(\d+)\s+плюс\s+(\d+)/iu,
    solve: (m) => Number(m[1]) + Number(m[2]),
  },
];

export const arithmeticResolver: FishingPoliceResolver = {
  puzzleType: 'arithmetic',
  resolve(question) {
    for (const pattern of PATTERNS) {
      const match = question.match(pattern.regex);
      if (match)
        return {
          answer: String(pattern.solve(match)),
          puzzleType: this.puzzleType,
        };
    }
    return { answer: null, puzzleType: this.puzzleType };
  },
};
