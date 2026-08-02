import { describe, expect, test } from 'bun:test';

import {
  decideLocationMovement,
  scoreLocationBuffs,
} from '../location-movement-policy.js';

const NOW = new Date('2026-07-12T11:00:00.000Z');

describe('location movement policy', () => {
  test('moves without history or after expiry', () => {
    expect(
      decideLocationMovement({ kind: 'none', buffs: [] }, [], NOW).shouldMove,
    ).toBe(true);
    expect(
      decideLocationMovement({ kind: 'ended', buffs: [] }, [], NOW).shouldMove,
    ).toBe(true);
  });

  test('moves unconditionally with exactly ten minutes remaining', () => {
    const decision = decideLocationMovement(
      {
        kind: 'active',
        arrivedAt: '2026-07-12T09:10:00.000Z',
        expiresAt: '2026-07-12T11:10:00.000Z',
        buffs: [{ type: 'rareness', value: 100 }],
      },
      [{ type: 'money', value: 1 }],
      NOW,
    );
    expect(decision).toEqual({
      shouldMove: true,
      reason: 'current-location-near-expiry',
    });
  });

  test('uses weighted scoring outside the near-expiry window', () => {
    const current = {
      kind: 'active' as const,
      arrivedAt: '2026-07-12T10:00:00.000Z',
      expiresAt: '2026-07-12T12:00:00.000Z',
      buffs: [{ type: 'rareness' as const, value: 10 }],
    };
    expect(
      decideLocationMovement(current, [{ type: 'money', value: 10 }], NOW)
        .shouldMove,
    ).toBe(false);
    expect(
      decideLocationMovement(
        current,
        [
          { type: 'cooldown', value: 10 },
          { type: 'money', value: 20 },
        ],
        NOW,
      ).shouldMove,
    ).toBe(true);
    expect(scoreLocationBuffs([{ type: 'money', value: 0 }])).toBe(0);
  });

  test('prioritizes cooldown, then rareness, then money', () => {
    expect(scoreLocationBuffs([{ type: 'cooldown', value: 10 }])).toBe(10);
    expect(scoreLocationBuffs([{ type: 'rareness', value: 10 }])).toBe(6);
    expect(scoreLocationBuffs([{ type: 'money', value: 10 }])).toBe(2);
  });
});
