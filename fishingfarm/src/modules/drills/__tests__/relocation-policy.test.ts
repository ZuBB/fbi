import { describe, expect, test } from 'bun:test';

import {
  decideLocationMovement,
  scoreLocationBuffs,
} from '../scouting/relocation-policy.js';

const NOW = new Date('2026-07-12T11:00:00.000Z');

describe('relocation policy', () => {
  test('moves without history or after expiry', () => {
    expect(
      decideLocationMovement({ kind: 'none', buffs: [] }, [], NOW).shouldMove,
    ).toBe(true);
    expect(
      decideLocationMovement(
        { kind: 'left', startedAt: '2026-07-12T10:00:00.000Z', buffs: [] },
        [],
        NOW,
      ).shouldMove,
    ).toBe(true);
  });

  test('moves unconditionally with exactly ten minutes remaining', () => {
    const decision = decideLocationMovement(
      {
        kind: 'active',
        startedAt: '2026-07-12T09:10:00.000Z',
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
      startedAt: '2026-07-12T10:00:00.000Z',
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

  test('counts cooldown only up to the cap', () => {
    const buffs = [
      { type: 'cooldown' as const, value: 30 },
      { type: 'rareness' as const, value: 10 },
    ];

    expect(scoreLocationBuffs(buffs, 20)).toBe(26);
    expect(scoreLocationBuffs(buffs, 0)).toBe(6);
  });

  test('ignores cooldown that fishing at its minimum cannot use', () => {
    const current = {
      kind: 'active' as const,
      startedAt: '2026-07-12T10:00:00.000Z',
      buffs: [{ type: 'rareness' as const, value: 10 }],
    };
    const candidate = [{ type: 'cooldown' as const, value: 40 }];

    expect(decideLocationMovement(current, candidate, NOW, 80)).toEqual({
      shouldMove: true,
      reason: 'candidate-score',
    });
    expect(decideLocationMovement(current, candidate, NOW, 0)).toEqual({
      shouldMove: false,
      reason: 'candidate-score-too-low',
    });
  });

  test('caps the current spot cooldown too', () => {
    const current = {
      kind: 'active' as const,
      startedAt: '2026-07-12T10:00:00.000Z',
      buffs: [{ type: 'cooldown' as const, value: 30 }],
    };
    const candidate = [
      { type: 'cooldown' as const, value: 20 },
      { type: 'rareness' as const, value: 10 },
    ];

    expect(decideLocationMovement(current, candidate, NOW).shouldMove).toBe(
      false,
    );
    expect(decideLocationMovement(current, candidate, NOW, 20).shouldMove).toBe(
      true,
    );
  });
});
