import { describe, expect, test } from 'bun:test';

import {
  compareWithTop,
  findKillingBlow,
  summarizeHits,
} from '../sea-boss-stats.js';

const HITS = [
  { player: 'gazdazubb', damage: 370 },
  { player: 'plainvale', damage: 155 },
  { player: 'gazdazubb', damage: 400 },
];

describe('sea boss stats', () => {
  test('sums each player, the hardest hitter first', () => {
    expect(summarizeHits(HITS)).toEqual([
      {
        player: 'gazdazubb',
        totalHits: 2,
        totalDamage: 770,
        avgDamage: 385,
        minDamage: 370,
        maxDamage: 400,
      },
      {
        player: 'plainvale',
        totalHits: 1,
        totalDamage: 155,
        avgDamage: 155,
        minDamage: 155,
        maxDamage: 155,
      },
    ]);
  });

  test('takes the one short player as the killing blow', () => {
    const differences = compareWithTop(HITS, [
      { login: 'GazdaZubb', damage: 770 },
      { login: 'plainvale', damage: 475 },
    ]);

    expect(differences).toEqual([
      { player: 'plainvale', counted: 475, seen: 155 },
    ]);
    expect(findKillingBlow(differences)).toEqual({
      player: 'plainvale',
      damage: 320,
    });
  });

  test('adds nothing when the hits are off for more than one player', () => {
    const differences = compareWithTop(HITS, [
      { login: 'gazdazubb', damage: 900 },
      { login: 'plainvale', damage: 475 },
    ]);

    expect(differences).toHaveLength(2);
    expect(findKillingBlow(differences)).toBeNull();
  });

  test('adds nothing when the game counted less than was seen', () => {
    const differences = compareWithTop(HITS, [
      { login: 'gazdazubb', damage: 700 },
    ]);

    expect(findKillingBlow(differences)).toBeNull();
  });
});
