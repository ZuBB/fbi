export const getFishingPoliceAnswerDelayMs = (
  random: () => number = Math.random,
): number => (Math.floor(random() * 4) + 2) * 1_000;

export const delayFishingPoliceAnswer = (
  random: () => number = Math.random,
  setTimer: typeof globalThis.setTimeout = globalThis.setTimeout,
): Promise<void> => new Promise((resolve) => {
  setTimer(resolve, getFishingPoliceAnswerDelayMs(random));
});
