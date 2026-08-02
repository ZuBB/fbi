import { normalizeOptionValue, parseOptions } from './options.js';
import type { FishingPoliceResolver } from './types.js';

const QUOTED_WORD_REGEX = /«([^»]+)»/u;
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

export const missingLetterResolver: FishingPoliceResolver = {
  puzzleType: 'missing-letter',
  resolve(question) {
    if (!/яка буква пропущена/iu.test(question))
      return { answer: null, puzzleType: this.puzzleType };

    const mask = question
      .match(QUOTED_WORD_REGEX)?.[1]
      ?.toLocaleUpperCase('uk-UA');
    const word = mask ? MISSING_LETTER_WORDS.get(mask) : undefined;
    const missingLetter =
      mask && word
        ? word[mask.indexOf('_')]?.toLocaleLowerCase('uk-UA')
        : undefined;
    const option = missingLetter
      ? parseOptions(question).find(
          (candidate): boolean =>
            normalizeOptionValue(candidate.value) === missingLetter,
        )
      : undefined;

    return { answer: option?.index ?? null, puzzleType: this.puzzleType };
  },
};
