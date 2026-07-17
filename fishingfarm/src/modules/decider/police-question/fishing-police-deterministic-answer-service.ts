export type DeterministicFishingPoliceAnswer = {
  answer: string;
  puzzleType: string;
};

export type FishingPoliceResolverResult = {
  answer: string | null;
  puzzleType: string;
};

export type FishingPoliceResolver = {
  puzzleType: string;
  resolve(question: string): FishingPoliceResolverResult | Promise<FishingPoliceResolverResult>;
};

type CandidateAnswer = {
  answer: string;
  index: number;
  puzzleType: string;
};

const FISH_COUNT_REGEXES = [
  /порахуй рибок!.*?тут:\s*(.*?)\s*\?/iu,
  /count the fish!.*?here:\s*(.*?)\s*\?/iu,
];
const QUOTED_WORD_REGEX = /«([^»]+)»/u;
const OPTION_REGEX = /(\d+)\)([^\s?]+)/gu;

const MISSING_LETTER_WORDS = new Map([
  ['Щ_КА', 'ЩУКА'],
  ['РИ_АК', 'РИБАК'],
  ['ВУ_КА', 'ВУДКА'],
  ['О_ЕТЕР', 'ОСЕТЕР'],
  ['ЧО_ЕН', 'ЧОВЕН'],
  ['ОК_НЬ', 'ОКУНЬ'],
  ['В_ГОР', 'ВУГОР'],
  ['С_ДАК', 'СУДАК'],
  ['ФО_ЕЛЬ', 'ФОРЕЛЬ'],
  ['КА_АСЬ', 'КАРАСЬ'],
]);

const UNSCRAMBLE_WORDS = [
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

const CATEGORY_EXCLUSION_WORDS = new Set([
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
]);

const CATEGORY_EXCLUSION_WORDS_BY_HEADING = new Map([
  ['інструмент', 'подушка'],
  ['фрукт', 'молоток'],
  ['гаряче', 'сніг'],
  ['тварина', 'праска'],
  ['планета', 'борщ'],
]);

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

const stripAnswerPrefix = (answer: string): string => {
  return answer.trim().replace(/^!+/, '').trim();
};

const toSendableAnswer = (answer: string): string => {
  return `!${stripAnswerPrefix(answer)}`;
};

const sortedLetters = (value: string): string => {
  return Array.from(value.toLocaleLowerCase('uk-UA')).toSorted().join('');
};

const parseOptions = (question: string): { index: string; value: string; }[] => {
  return [...question.matchAll(OPTION_REGEX)].map((match): { index: string; value: string; } => {
    return {
      index: match[1] ?? '',
      value: (match[2] ?? '').trim(),
    };
  }).filter((option): string => option.index && option.value);
};

const normalizeOptionValue = (value: string): string => {
  return value.toLocaleLowerCase('uk-UA').replace(/[^\p{L}]/gu, '');
};

const exactArithmeticPatterns: Array<{
  regex: RegExp;
  solve(match: RegExpMatchArray): number;
}> = [
  {
    regex: /\((\d+)\s+плюс\s+(\d+)\)\s+помножити\s+на\s+(\d+)/iu,
    solve: (match): number => (Number(match[1]) + Number(match[2])) * Number(match[3]),
  },
  {
    regex: /(\d+)\s+помножити\s+на\s+(\d+),?\s+і\s+відняти\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) * Number(match[2]) - Number(match[3]),
  },
  {
    regex: /(\d+)\s+додати\s+(\d+),?\s+і\s+помножити\s+на\s+(\d+)/iu,
    solve: (match): number => (Number(match[1]) + Number(match[2])) * Number(match[3]),
  },
  {
    regex: /яке\s+добуток\s+(\d+)\s+і\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) * Number(match[2]),
  },
  {
    regex: /скільки\s+буде\s+(\d+)\s+помножити\s+на\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) * Number(match[2]),
  },
  {
    regex: /помножте\s+(\d+)\s+на\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) * Number(match[2]),
  },
  {
    regex: /(\d+)\s+разів\s+по\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) * Number(match[2]),
  },
  {
    regex: /додайте\s+(\d+)\s+до\s+(\d+)/iu,
    solve: (match): number => Number(match[2]) + Number(match[1]),
  },
  {
    regex: /яка\s+сума\s+(\d+)\s+і\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) + Number(match[2]),
  },
  {
    regex: /скільки\s+буде\s+(\d+)\s+додати\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) + Number(match[2]),
  },
  {
    regex: /(\d+)\s+плюс\s+(\d+)/iu,
    solve: (match): number => Number(match[1]) + Number(match[2]),
  },
];

const fishCountResolver: FishingPoliceResolver = {
  puzzleType: 'fish-count',
  resolve(question): { answer: null; puzzleType: string; } | { answer: string; puzzleType: string; } {
    const match = FISH_COUNT_REGEXES
      .map((regex): RegExpMatchArray | null => question.match(regex))
      .find((value): boolean => value !== null);

    if (!match) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const subject = match[1] ?? '';
    const count = [...subject.matchAll(/🐟/gu)].length;

    return {
      answer: String(count),
      puzzleType: this.puzzleType,
    };
  },
};

const missingLetterResolver: FishingPoliceResolver = {
  puzzleType: 'missing-letter',
  resolve(question): { answer: string | null; puzzleType: string; } {
    if (!/яка буква пропущена/iu.test(question)) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const mask = question.match(QUOTED_WORD_REGEX)?.[1]?.toLocaleUpperCase('uk-UA');
    const word = mask ? MISSING_LETTER_WORDS.get(mask) : null;

    if (!mask || !word) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const missingIndex = mask.indexOf('_');
    const missingLetter = word[missingIndex]?.toLocaleLowerCase('uk-UA');

    if (!missingLetter) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const option = parseOptions(question).find((candidate): boolean => {
      return normalizeOptionValue(candidate.value) === missingLetter;
    });

    return {
      answer: option?.index ?? null,
      puzzleType: this.puzzleType,
    };
  },
};

const unscrambleResolver: FishingPoliceResolver = {
  puzzleType: 'unscramble',
  resolve(question): { answer: string | null; puzzleType: string; } {
    if (!/розбери слово|unscramble the letters/iu.test(question)) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const scrambled = question.match(QUOTED_WORD_REGEX)?.[1];

    if (!scrambled) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const target = sortedLetters(scrambled);
    const word = UNSCRAMBLE_WORDS.find((candidate): boolean => sortedLetters(candidate) === target);

    return {
      answer: word ?? null,
      puzzleType: this.puzzleType,
    };
  },
};

const arithmeticResolver: FishingPoliceResolver = {
  puzzleType: 'arithmetic',
  resolve(question): { answer: null; puzzleType: string; } | { answer: string; puzzleType: string; } {
    const pattern = exactArithmeticPatterns
      .map((candidate): { candidate: { regex: RegExp; solve(match: RegExpMatchArray): number; }; match: RegExpMatchArray | null; } => {
        return {
          candidate,
          match: question.match(candidate.regex),
        };
      })
      .find((candidate): boolean => candidate.match !== null);

    if (!pattern?.match) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    return {
      answer: String(pattern.candidate.solve(pattern.match)),
      puzzleType: this.puzzleType,
    };
  },
};

const categoryExclusionResolver: FishingPoliceResolver = {
  puzzleType: 'category-exclusion',
  resolve(question): { answer: string | null; puzzleType: string; } {
    if (!/що[^:?!]*\sне(?:\s|:)|what is not/iu.test(question)) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const normalizedQuestion = question.toLocaleLowerCase('uk-UA');
    const categoryExclusion = [...CATEGORY_EXCLUSION_WORDS_BY_HEADING].find(([heading]): boolean => {
      return normalizedQuestion.includes(heading);
    })?.[1];
    const options = parseOptions(question);
    const categoryOption = categoryExclusion
      ? options.find((candidate): boolean => normalizeOptionValue(candidate.value) === categoryExclusion)
      : null;
    const option = categoryOption ?? options.find((candidate): boolean => {
      return CATEGORY_EXCLUSION_WORDS.has(normalizeOptionValue(candidate.value));
    });

    return {
      answer: option?.index ?? null,
      puzzleType: this.puzzleType,
    };
  },
};

const genericMultipleChoiceResolver: FishingPoliceResolver = {
  puzzleType: 'generic-multiple-choice',
  resolve(question): { answer: string | null; puzzleType: string; } {
    const options = parseOptions(question);

    if (options.length < 2 || !/риба|риб|fish/iu.test(question)) {
      return { answer: null, puzzleType: this.puzzleType };
    }

    const fishingOptions = options.filter((candidate): boolean => {
      return FISHING_WORDS.has(normalizeOptionValue(candidate.value));
    });

    return {
      answer: fishingOptions.length === 1 ? fishingOptions[0].index : null,
      puzzleType: this.puzzleType,
    };
  },
};

const defaultResolvers = [
  fishCountResolver,
  missingLetterResolver,
  unscrambleResolver,
  arithmeticResolver,
  categoryExclusionResolver,
  genericMultipleChoiceResolver,
];

const isRejected = (answer: string, rejectedAnswers: string[]): boolean => {
  const normalizedAnswer = stripAnswerPrefix(answer);
  const normalizedRejected = new Set(rejectedAnswers.map(stripAnswerPrefix));

  return normalizedRejected.has(normalizedAnswer);
};

const chooseMostPopularAnswer = (candidates: CandidateAnswer[]): { answer: string; puzzleType: string; } | null => {
  if (candidates.length === 0) {
    return null;
  }

  const byAnswer = new Map<string, { count: number; firstIndex: number; puzzleType: string }>();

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
    const byCount = right[1].count - left[1].count;

    if (byCount !== 0) {
      return byCount;
    }

    return left[1].firstIndex - right[1].firstIndex;
  })[0];

  if (!winner) {
    return null;
  }

  return {
    answer: toSendableAnswer(winner[0]),
    puzzleType: winner[1].puzzleType,
  };
};

export class FishingPoliceDeterministicAnswerService {
  constructor(private readonly resolvers: FishingPoliceResolver[] = defaultResolvers) {}

  async answer(
    question: string,
    rejectedAnswers: string[] = [],
  ): Promise<DeterministicFishingPoliceAnswer | null> {
    const results = await Promise.all(
      this.resolvers.map(async (resolver, index): Promise<{ index: number; result: FishingPoliceResolverResult; }> => {
        const result = await resolver.resolve(question);

        return {
          index,
          result,
        };
      }),
    );
    const candidates = results.flatMap<CandidateAnswer>(({ index, result }): { answer: string; index: number; puzzleType: string; }[] => {
      const answer = result.answer ? stripAnswerPrefix(result.answer) : '';

      if (!answer || isRejected(answer, rejectedAnswers)) {
        return [];
      }

      return [{
        answer,
        index,
        puzzleType: result.puzzleType,
      }];
    });

    return chooseMostPopularAnswer(candidates);
  }
}
