import { describe, expect, test } from 'bun:test';

import {
  calculateDynamicFishingCooldownMs,
  calculateLocationCooldownCap,
} from '../fishing-cooldown.js';

const cooldownBuff = (
  buff_source: string,
  buff_value: number,
): { buff_source: string; buff_type: string; buff_value: number } => ({
  buff_source,
  buff_type: 'cooldown',
  buff_value,
});

describe('dynamic fishing cooldown', () => {
  test('multiplies reductions from each source and each consumable stack before rounding up', () => {
    const values = [17, 21, 4, 15, 15, 15, 30];
    const buffs = values.map((buff_value, index) => ({
      buff_source: `source-${index}`,
      buff_type: 'cooldown',
      buff_operation: 'percent' as const,
      buff_value,
    }));
    expect(calculateDynamicFishingCooldownMs(buffs)).toBe(82_000);
    expect(
      calculateDynamicFishingCooldownMs([
        { ...buffs[0], buff_value: 10 },
        { ...buffs[1], buff_value: 15 },
      ]),
    ).toBe(230_000);
  });

  test('falls back to the base cooldown without a snapshot', () => {
    expect(calculateDynamicFishingCooldownMs([])).toBe(300_000);
  });

  test('does not schedule fishing below the game minimum cooldown', () => {
    const values = [26, 30, 15, 15, 15, 15, 10, 30];
    const buffs = values.map((buff_value, index) => ({
      buff_source: `source-${index}`,
      buff_type: 'cooldown',
      buff_operation: 'percent' as const,
      buff_value,
    }));

    expect(calculateDynamicFishingCooldownMs(buffs)).toBe(60_000);
  });

  test('applies boat cooldown only on water', () => {
    const buffs = [
      {
        buff_source: 'equipment:ring',
        buff_type: 'cooldown',
        buff_operation: 'percent' as const,
        buff_value: 20,
      },
      {
        buff_source: 'boat:stack-1',
        buff_type: 'cooldown',
        buff_operation: 'percent' as const,
        buff_value: 50,
      },
    ];

    expect(calculateDynamicFishingCooldownMs(buffs, 'water')).toBe(120_000);
    expect(calculateDynamicFishingCooldownMs(buffs, 'shore')).toBe(240_000);
    expect(calculateDynamicFishingCooldownMs(buffs, 'unknown')).toBe(240_000);
  });

  test('matches the observed cooldown with three speed-potion stacks', () => {
    const buffs = [
      ['equipment:boots', 17],
      ['boat', 13],
      ['profile:prestige', 28],
      ['recipes:potion:speed-potion:stack-1', 15],
      ['recipes:potion:speed-potion:stack-2', 15],
      ['recipes:potion:speed-potion:stack-3', 15],
    ].map(([buff_source, buff_value]) => ({
      buff_source: String(buff_source),
      buff_type: 'cooldown',
      buff_operation: 'percent' as const,
      buff_value: Number(buff_value),
    }));

    expect(calculateDynamicFishingCooldownMs(buffs, 'water')).toBe(96_000);
  });
});

describe('location cooldown cap', () => {
  test('leaves 80% to a location without other cooldown buffs', () => {
    expect(calculateLocationCooldownCap([])).toBe(80);
  });

  test('ignores the current location and other buff types', () => {
    expect(
      calculateLocationCooldownCap([
        cooldownBuff('equipment:ring', 50),
        cooldownBuff('location', 40),
        { buff_source: 'equipment:hat', buff_type: 'money', buff_value: 30 },
      ]),
    ).toBe(60);
  });

  test('counts the boat only on water', () => {
    const buffs = [
      cooldownBuff('equipment:ring', 20),
      cooldownBuff('boat:stack-1', 50),
    ];

    expect(calculateLocationCooldownCap(buffs, 'water')).toBe(50);
    expect(calculateLocationCooldownCap(buffs, 'shore')).toBe(75);
  });

  test('leaves nothing once other buffs reach the minimum', () => {
    const buffs = [26, 30, 15, 15, 15, 15, 10, 30].map((value, index) =>
      cooldownBuff(`source-${index}`, value),
    );

    expect(calculateLocationCooldownCap(buffs)).toBe(0);
  });
});
