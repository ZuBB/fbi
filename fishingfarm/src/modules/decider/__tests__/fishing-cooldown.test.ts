import { describe, expect, test } from 'bun:test';

import { calculateDynamicFishingCooldownMs } from '../fishing-cooldown.js';

describe('dynamic fishing cooldown', () => {
  test('adds reductions from each source and each consumable stack before rounding up', () => {
    const values = [17, 21, 4, 15, 15, 15, 30];
    const buffs = values.map((buff_value, index) => ({
      buff_source: `source-${index}`,
      buff_type: 'cooldown',
      buff_operation: 'percent' as const,
      buff_value,
    }));
    expect(
      calculateDynamicFishingCooldownMs({ baseCooldownMs: 300_000, buffs }),
    ).toBe(60_000);
    expect(
      calculateDynamicFishingCooldownMs({
        baseCooldownMs: 300_000,
        buffs: [
          { ...buffs[0], buff_value: 10 },
          { ...buffs[1], buff_value: 15 },
        ],
      }),
    ).toBe(225_000);
  });

  test('falls back to the base cooldown without a snapshot', () => {
    expect(
      calculateDynamicFishingCooldownMs({ baseCooldownMs: 300_000, buffs: [] }),
    ).toBe(300_000);
  });

  test('does not schedule fishing below the game minimum cooldown', () => {
    const values = [26, 30, 15, 15, 15, 15, 10, 30];
    const buffs = values.map((buff_value, index) => ({
      buff_source: `source-${index}`,
      buff_type: 'cooldown',
      buff_operation: 'percent' as const,
      buff_value,
    }));

    expect(
      calculateDynamicFishingCooldownMs({ baseCooldownMs: 300_000, buffs }),
    ).toBe(60_000);
  });
});
