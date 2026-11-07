import { FISHING_POLICE_ANSWER_PREFIX } from '../../shared/protocol/fishing-police-challenge.js';

const OPTION_NUMBER_PLACEHOLDER_REGEX = /!\s*<\s*номер\s*>/iu;

// Twitch silently refuses some prefixed answers, such as `!вугор`, while the
// game takes numbers and words without the prefix. Option numbers have only
// been seen accepted with it, so they keep it.
export const toFishingPoliceChatText = (
  question: string,
  answer: string,
): string => {
  if (OPTION_NUMBER_PLACEHOLDER_REGEX.test(question)) return answer;
  return answer.startsWith(FISHING_POLICE_ANSWER_PREFIX)
    ? answer.slice(FISHING_POLICE_ANSWER_PREFIX.length)
    : answer;
};
