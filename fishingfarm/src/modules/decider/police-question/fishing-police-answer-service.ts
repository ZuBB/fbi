import { Ollama, ChatRequest } from 'ollama';

const OBJECT_VALUE = 'object';
const STRING_VALUE = 'string';
const ANSWER_VALUE = 'answer';
const SYSTEM_VALUE = 'system';
const TEXT__VALUE = ' ';
const USER_VALUE = 'user';
const PREVIOUS_ATTEMPTS_VALUE = 'Previous attempts:';
const THE_GAME_DID_NOT_CONFIRM_THESE_ANSWERS_VALUE =
  'The game did not confirm these answers:';
const DO_NOT_RETURN_ANY_ANSWER_FROM_THIS_LIST_RE_CHECK_TH_BE316CC9_VALUE =
  'Do not return any answer from this list. Re-check the puzzle and choose another valid answer.';
const TEXT__VALUE_2 = '\n';

import { FISHING_BOT_NAME } from '../../../shared/constants/chat.js';
import { runtimeConfig } from '../../../shared/index.js';

type OllamaChatClient = Pick<Ollama, 'chat'>;

type FishingPoliceAnswerServiceOptions = {
  client?: OllamaChatClient;
  host?: string;
  keepAlive?: string;
  model?: string;
};

const SYSTEM_PROMPT = [
  `You solve short puzzles in a ${FISHING_BOT_NAME} game asked by fishing police.`,
  'Questions may be Ukrainian or English.',
  'Return JSON only: {"answer":"VALUE"}.',
  'Never include ! in the answer value.',
  'The answer may be a number, an option number, or a word.',
  'Ignore bot names, addressees, marker emoji, and deadline text.',
  'For fish-counting puzzles, count only fish emoji inside the requested sequence after тут: or here:; do not count fish emoji in the first part of the message, where it may appear as a marker/prefix.',
  'For arithmetic, compute exactly. Ukrainian math words: плюс means +, додати means +, Додайте A до B means B + A, сума A і B means A + B, помножити на means *, Помножте A на B means A * B, добуток A і B means A * B, A разів по B means A * B, відняти means -.',
  'Respect parentheses. For "A додати B, і помножити на C", add first, then multiply: (A + B) * C. For "A помножити на B, і відняти C", multiply first, then subtract: (A * B) - C.',
  'For missing-letter puzzles, first complete the whole word, then take exactly the letter replacing _, find that letter in the numbered options, and return that option number. Never return the position of the blank in the word.',
  'Example: Щ_КА completes to ЩУКА, the missing letter is у, and if the options are 1)е 2)і 3)о 4)у 5)а, return 4.',
  'Known missing-letter words: Щ_КА=ЩУКА, РИ_АК=РИБАК, ВУ_КА=ВУДКА, О_ЕТЕР=ОСЕТЕР, ЧО_ЕН=ЧОВЕН, ОК_НЬ=ОКУНЬ, В_ГОР=ВУГОР, С_ДАК=СУДАК, ФО_ЕЛЬ=ФОРЕЛЬ, КА_АСЬ=КАРАСЬ.',
  'For unscramble puzzles, usually fishing/game-related but not guaranteed. Return a real, well-known dictionary word that uses exactly the provided letters once each. Do not invent a word. If several dictionary words are possible, prefer the fishing/game-related one.',
  'When the requested answer placeholder is !<слово> or !<word>, return a word, never a number or option number.',
  'Known words include: щука, вудка, сазан, човен, лящ, окунь, форель, карась, налим, рибак, якір, краб, краби, сом, вугор, судак, бичок, whale.',
  'For category exclusion puzzles, return the option number that does not belong.',
  'For generic multiple-choice puzzles, when possible answers are supplied, choose the correct option and return its option number.',
  'Do not include explanation, units, markdown, or extra fields.',
];

const buildOllamaOptions = (
  model: string,
  keepAlive: string,
  question: string,
  retryHint: string,
): ChatRequest => {
  const content = [question, retryHint].filter(Boolean).join('\n\n');
  return {
    model,
    keep_alive: keepAlive,
    stream: false,
    think: false,
    format: {
      type: OBJECT_VALUE,
      properties: {
        answer: {
          type: STRING_VALUE,
        },
      },
      required: [ANSWER_VALUE],
    },
    options: {
      temperature: 0,
    },
    messages: [
      { role: SYSTEM_VALUE, content: SYSTEM_PROMPT.join(TEXT__VALUE) },
      { role: USER_VALUE, content },
    ],
  };
};

const stripAnswerPrefix = (answer: string): string => {
  return answer.trim().replace(/^!+/, '').trim();
};

const parseAnswer = (content: string): string | null => {
  try {
    const parsed = JSON.parse(content) as unknown;

    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      ANSWER_VALUE in parsed &&
      (typeof parsed.answer === 'number' || typeof parsed.answer === 'string')
    ) {
      return stripAnswerPrefix(String(parsed.answer)) || null;
    }
  } catch {
    // Fall through to text parsing; some local models ignore JSON mode.
  }

  const answer = stripAnswerPrefix(
    content.replace(/^відповідь\s*:\s*/iu, '').replace(/^answer\s*:\s*/iu, ''),
  );

  return answer || null;
};

const normalizeRejectedAnswer = (answer: string): string => {
  return stripAnswerPrefix(answer);
};

const requiresWordAnswer = (question: string): boolean => {
  return /!\s*<\s*(слово|word)\s*>/iu.test(question);
};

const isNumericAnswer = (answer: string): boolean => {
  return /^\d+$/u.test(answer);
};

const createRetryPromptSection = (rejectedAnswers: string[]): string => {
  const normalizedAnswers = rejectedAnswers
    .map(normalizeRejectedAnswer)
    .filter(Boolean);

  if (normalizedAnswers.length === 0) {
    return '';
  }

  return [
    PREVIOUS_ATTEMPTS_VALUE,
    THE_GAME_DID_NOT_CONFIRM_THESE_ANSWERS_VALUE,
    ...normalizedAnswers.map((answer): string => `- ${answer}`),
    DO_NOT_RETURN_ANY_ANSWER_FROM_THIS_LIST_RE_CHECK_TH_BE316CC9_VALUE,
  ].join(TEXT__VALUE_2);
};

export class FishingPoliceAnswerService {
  private readonly client: OllamaChatClient;
  private readonly keepAlive: string;
  private readonly model: string;

  constructor(options: FishingPoliceAnswerServiceOptions = {}) {
    const host = options.host ?? runtimeConfig.ollama.host;

    this.client = options.client ?? new Ollama({ host });
    this.keepAlive = options.keepAlive ?? runtimeConfig.ollama.keepAlive;
    this.model = options.model ?? runtimeConfig.ollama.fishingPoliceModel;
  }

  async answer(
    question: string,
    rejectedAnswers: string[] = [],
  ): Promise<string> {
    const retryHint = createRetryPromptSection(rejectedAnswers);

    const options = buildOllamaOptions(
      this.model,
      this.keepAlive,
      question,
      retryHint,
    );
    const response = await this.client.chat({ ...options, stream: false });
    const answer = parseAnswer(response.message.content.trim());

    if (!answer) {
      throw new Error(
        `Ollama did not return an answer: ${response.message.content}`,
      );
    }

    if (requiresWordAnswer(question) && isNumericAnswer(answer)) {
      throw new Error(
        `Ollama returned numeric answer for word puzzle: ${response.message.content}`,
      );
    }

    return `!${answer}`;
  }
}
