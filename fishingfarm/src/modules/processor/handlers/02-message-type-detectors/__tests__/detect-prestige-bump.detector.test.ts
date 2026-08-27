import { describe, expect, test } from 'bun:test';

import { detectPrestigeBumpDetector } from '../detect-prestige-bump.detector.js';

describe('detect prestige bump', () => {
  test('detects the successful prestige response', () => {
    expect(
      detectPrestigeBumpDetector.check(
        'ПРЕСТИЖ 9! ★★★★★★★★★ 💸 Податок: -463,144🪶',
        '🌟',
      ),
    ).toBe(true);
  });

  test('does not detect a prestige confirmation prompt as a bump', () => {
    expect(
      detectPrestigeBumpDetector.check('престиж коштуватиме...', '⚠️'),
    ).toBe(false);
  });
});
