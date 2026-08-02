import { defaultFishingPoliceResolvers } from './deterministic-resolvers/index.js';
import type {
  FishingPoliceResolver,
  FishingPoliceResolverResult,
} from './deterministic-resolvers/types.js';

export type {
  FishingPoliceResolver,
  FishingPoliceResolverResult,
} from './deterministic-resolvers/types.js';

export type DeterministicFishingPoliceAnswer = {
  answer: string;
  puzzleType: string;
};

type CandidateAnswer = {
  answer: string;
  index: number;
  puzzleType: string;
};

const stripAnswerPrefix = (answer: string): string => {
  return answer.trim().replace(/^!+/, '').trim();
};

const isRejected = (answer: string, rejectedAnswers: string[]): boolean => {
  const normalizedAnswer = stripAnswerPrefix(answer);
  const normalizedRejected = new Set(rejectedAnswers.map(stripAnswerPrefix));

  return normalizedRejected.has(normalizedAnswer);
};

const chooseMostPopularAnswer = (
  candidates: CandidateAnswer[],
): DeterministicFishingPoliceAnswer | null => {
  if (candidates.length === 0) {
    return null;
  }

  const byAnswer = new Map<
    string,
    { count: number; firstIndex: number; puzzleType: string }
  >();

  for (const candidate of candidates) {
    const current = byAnswer.get(candidate.answer);

    if (!current) {
      byAnswer.set(candidate.answer, {
        count: 1,
        firstIndex: candidate.index,
        puzzleType: candidate.puzzleType,
      });
      continue;
    }

    current.count += 1;
    current.firstIndex = Math.min(current.firstIndex, candidate.index);
  }

  const winner = [...byAnswer.entries()].toSorted((left, right): number => {
    return (
      right[1].count - left[1].count || left[1].firstIndex - right[1].firstIndex
    );
  })[0];

  return winner
    ? { answer: `!${winner[0]}`, puzzleType: winner[1].puzzleType }
    : null;
};

export class FishingPoliceDeterministicAnswerService {
  constructor(
    private readonly resolvers: FishingPoliceResolver[] = defaultFishingPoliceResolvers,
  ) {}

  async answer(
    question: string,
    rejectedAnswers: string[] = [],
  ): Promise<DeterministicFishingPoliceAnswer | null> {
    const results = await Promise.all(
      this.resolvers.map(
        async (
          resolver,
          index,
        ): Promise<{ index: number; result: FishingPoliceResolverResult }> => {
          return { index, result: await resolver.resolve(question) };
        },
      ),
    );
    const candidates = results.flatMap<CandidateAnswer>(({ index, result }) => {
      const answer = result.answer ? stripAnswerPrefix(result.answer) : '';

      return !answer || isRejected(answer, rejectedAnswers)
        ? []
        : [{ answer, index, puzzleType: result.puzzleType }];
    });

    return chooseMostPopularAnswer(candidates);
  }
}
