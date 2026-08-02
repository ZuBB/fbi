import { MILLISECONDS_PER_SECOND } from '../../../shared/constants/time.js';

const RANDOM_DELAY_RANGE_SECONDS = 4;
const MINIMUM_DELAY_SECONDS = 2;

export const getFishingPoliceAnswerDelayMs = (
  random: () => number = Math.random,
): number =>
  (Math.floor(random() * RANDOM_DELAY_RANGE_SECONDS) + MINIMUM_DELAY_SECONDS) *
  MILLISECONDS_PER_SECOND;

export const delayFishingPoliceAnswer = (
  random: () => number = Math.random,
  setTimer: typeof globalThis.setTimeout = globalThis.setTimeout,
): Promise<void> =>
  new Promise((resolve) => {
    setTimer(resolve, getFishingPoliceAnswerDelayMs(random));
  });
