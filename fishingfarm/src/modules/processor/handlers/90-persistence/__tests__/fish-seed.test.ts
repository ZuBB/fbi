import { describe, expect, test } from 'bun:test';

import type { AquariumFish } from '../../../../../shared/protocol/fish.js';
import { planFishSeed } from '../fish-seed.js';

const kinds = (count: number): AquariumFish[] =>
  Array.from({ length: count }, (_, index) => ({
    emoji: '🐟',
    name: `Риба ${index + 1}`,
    group: 'standard',
  }));

const total = (rows: { count: number }[]): number =>
  rows.reduce((sum, row) => sum + row.count, 0);

describe('planFishSeed', () => {
  test('gives the first kind the rest of the tier', () => {
    const rows = planFishSeed({
      fish: kinds(70),
      fishTotal: 15_000,
      existing: new Map(),
    });

    expect(rows).toHaveLength(70);
    expect(rows[0]?.count).toBe(14_931);
    expect(rows.slice(1).every((row) => row.count === 1)).toBe(true);
    expect(total(rows)).toBe(15_000);
  });

  test('handles a low tier', () => {
    const rows = planFishSeed({
      fish: kinds(29),
      fishTotal: 100,
      existing: new Map(),
    });

    expect(rows[0]?.count).toBe(72);
    expect(total(rows)).toBe(100);
  });

  test('never goes below one catch per kind', () => {
    const tooLow = planFishSeed({
      fish: kinds(30),
      fishTotal: 10,
      existing: new Map(),
    });
    const noTier = planFishSeed({
      fish: kinds(5),
      fishTotal: null,
      existing: new Map(),
    });

    expect(tooLow.every((row) => row.count === 1)).toBe(true);
    expect(noTier.every((row) => row.count === 1)).toBe(true);
  });

  test('keeps live counts, which the tier already includes', () => {
    const rows = planFishSeed({
      fish: kinds(3),
      fishTotal: 100,
      existing: new Map([
        ['Риба 2', 5],
        ['Риба 9', 4],
      ]),
    });

    expect(rows.map((row) => row.count)).toEqual([94, 5, 1]);
  });

  test('counts a kind listed twice once', () => {
    const fish = [...kinds(2), { emoji: '🐟', name: 'Риба 1', group: 'ep1' }];

    expect(planFishSeed({ fish, fishTotal: 10, existing: new Map() })).toEqual([
      { emoji: '🐟', name: 'Риба 1', group: 'standard', count: 9 },
      { emoji: '🐟', name: 'Риба 2', group: 'standard', count: 1 },
    ]);
  });

  test('plans nothing for an empty aquarium', () => {
    expect(
      planFishSeed({ fish: [], fishTotal: 100, existing: new Map() }),
    ).toEqual([]);
  });
});
