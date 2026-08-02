import { describe, expect, test } from 'bun:test';

import { extractIntelligenceNotReadyMeaning } from '../intelligence-not-ready-meaning.extractor.js';

const OBSERVED_AT = '2026-07-28T19:46:53.305Z';

describe('extractIntelligenceNotReadyMeaning', () => {
  test.each([
    ['@gazdazubb, зачекай 19с перед наступною розвідкою!', 19],
    ['@gazdazubb, зачекай 3хв перед наступною розвідкою!', 180],
    ['@gazdazubb, зачекай 3хв 12с перед наступною розвідкою!', 192],
  ])('parses %s', (message, remainingSeconds) => {
    const meaning = extractIntelligenceNotReadyMeaning(message, OBSERVED_AT);

    expect(meaning).toEqual({
      objectType: 'intelligence-not-ready',
      state: {
        remainingSeconds,
        nextAllowedAt: new Date(
          Date.parse(OBSERVED_AT) + remainingSeconds * 1_000,
        ).toISOString(),
      },
    });
  });

  test('rejects malformed cooldowns', () => {
    expect(
      extractIntelligenceNotReadyMeaning(
        '@gazdazubb, зачекай трохи перед наступною розвідкою!',
        OBSERVED_AT,
      ),
    ).toBeNull();
  });
});
