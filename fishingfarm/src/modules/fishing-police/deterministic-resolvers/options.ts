const UK_UA_VALUE = 'uk-UA';

const OPTION_REGEX = /(\d+)\)([^\s?]+)/gu;

export type FishingPoliceOption = {
  index: string;
  value: string;
};

export const parseOptions = (question: string): FishingPoliceOption[] => {
  return [...question.matchAll(OPTION_REGEX)]
    .map(
      (match): FishingPoliceOption => ({
        index: match[1] ?? '',
        value: (match[2] ?? '').trim(),
      }),
    )
    .filter((option): boolean => Boolean(option.index && option.value));
};

export const normalizeOptionValue = (value: string): string => {
  return value.toLocaleLowerCase(UK_UA_VALUE).replace(/[^\p{L}]/gu, '');
};
