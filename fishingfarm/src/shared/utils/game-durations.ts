import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../constants/time.js';

// '... Зачекай 1хв 48с ...', '... Зачекай 28с ...'
const WAIT_PATTERN = /зачекай\s*(?:(\d+)\s*хв)?\s*(?:(\d+)\s*с)?/iu;
// '... ~79 хв залишилось ...'
const REMAINING_PATTERN = /~\s*(\d+)\s*хв залишилось/u;
// '... пішов у шахту на 5 хв ...'
const ACTIVITY_PATTERN = / на (\d+) хв/u;
// 'кулдаун атаки! 10с ⏳'
const ATTACK_COOLDOWN_PATTERN = /кулдаун атаки!\s*(\d+)\s*с/u;

const minutesToMs = (minutes: number): number =>
  minutes * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

export const parseWaitMs = (text: string): number | null => {
  const match = text.match(WAIT_PATTERN);

  if (!match || (match[1] === undefined && match[2] === undefined)) {
    return null;
  }

  const seconds =
    Number(match[1] ?? 0) * SECONDS_PER_MINUTE + Number(match[2] ?? 0);

  return seconds * MILLISECONDS_PER_SECOND;
};

export const parseRemainingMs = (text: string): number | null => {
  const minutes = text.match(REMAINING_PATTERN)?.[1];

  return minutes === undefined ? null : minutesToMs(Number(minutes));
};

export const parseActivityMs = (text: string): number | null => {
  const minutes = text.match(ACTIVITY_PATTERN)?.[1];

  return minutes === undefined ? null : minutesToMs(Number(minutes));
};

export const parseAttackCooldownMs = (text: string): number | null => {
  const seconds = text.match(ATTACK_COOLDOWN_PATTERN)?.[1];

  return seconds === undefined
    ? null
    : Number(seconds) * MILLISECONDS_PER_SECOND;
};
