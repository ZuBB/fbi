import { describe, expect, test } from 'bun:test';

import {
  delayFishingPoliceAnswer,
  getFishingPoliceAnswerDelayMs,
} from '../police-question/fishing-police-answer-delay.js';

describe('fishing police answer delay', () => {
  test('selects an integer delay from two through five seconds', () => {
    expect(
      [0, 0.249, 0.5, 0.999].map((value): number =>
        getFishingPoliceAnswerDelayMs(() => value),
      ),
    ).toEqual([2_000, 2_000, 4_000, 5_000]);
  });

  test('uses the selected delay through the injected timer', async () => {
    const delays: number[] = [];
    await delayFishingPoliceAnswer(() => 0.75, ((
      callback: () => void,
      delay?: number,
    ): ReturnType<typeof setTimeout> => {
      delays.push(delay ?? 0);
      callback();
      return 1 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);

    expect(delays).toEqual([5_000]);
  });
});
