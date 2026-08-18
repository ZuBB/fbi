import { describe, expect, test } from 'bun:test';

import type { BuffsRepository } from '../../../infra/db/index.js';
import type { StatesTable } from '../../../infra/db/schema.js';
import type { SourceBuffsState } from '../../../shared/protocol/current-buffs.js';
import { rebuildBuffProjections } from '../decider-service.js';

const effect = (
  source: string,
  value: number,
): SourceBuffsState['effects'][number] => ({
  source,
  sourceLabel: source,
  type: 'cooldown' as const,
  value,
  perStackValue: value,
  stackCount: 1,
  validTill: null,
  rawSegment: source,
  usableForCooldown: true,
});

const row = (
  object_type: string,
  changed_at: string,
  state: unknown,
  player: string | null = null,
): StatesTable => ({
  object_type,
  changed_at,
  valid_till: null,
  player,
  state: JSON.stringify(state),
});

describe('buff projection rebuild', () => {
  test('keeps temporary source durations authoritative over a newer player summary', () => {
    const playerEffects = [
      effect('boat', 30),
      effect('consumable:speed-potion', 60),
    ];
    const sourceCalls: Array<[string, unknown[]]> = [];
    const repository = {
      replacePlayerProjection: (effects: unknown[]): void => {
        expect(effects).toEqual(playerEffects);
      },
      replaceSourceProjection: (source: string, effects: unknown[]): void => {
        sourceCalls.push([source, effects]);
      },
      replaceTwoDayEventProjection: (): void => {},
    } as unknown as BuffsRepository;

    rebuildBuffProjections(
      [
        row(
          'boat',
          '2026-08-01T00:00:00.000Z',
          { effects: [effect('boat', 13)] },
          '@ortusss',
        ),
        row(
          'boat',
          '2026-08-01T00:01:00.000Z',
          { effects: [effect('boat', 21)] },
          '@gazdazubb',
        ),
        row(
          'player-buffs',
          '2026-08-01T00:02:00.000Z',
          {
            observedAt: '2026-08-01T00:02:00.000Z',
            effects: playerEffects,
          },
          '@gazdazubb',
        ),
        row(
          'source-buffs:consumable:speed-potion:old',
          '2026-08-01T00:01:30.000Z',
          {
            mode: 'temporary',
            source: 'consumable:speed-potion',
            observedAt: '2026-08-01T00:01:30.000Z',
            validTill: '2026-08-01T05:01:30.000Z',
            effects: [effect('consumable:speed-potion', 15)],
          },
        ),
      ],
      repository,
    );

    expect(sourceCalls).toEqual([
      ['consumable:speed-potion', [effect('consumable:speed-potion', 15)]],
      ['boat', [effect('boat', 21)]],
    ]);
  });

  test('applies target-player source states that are newer than the summary', () => {
    const sourceCalls: Array<[string, unknown[]]> = [];
    const repository = {
      replacePlayerProjection: (): void => {},
      replaceSourceProjection: (source: string, effects: unknown[]): void => {
        sourceCalls.push([source, effects]);
      },
      replaceTwoDayEventProjection: (): void => {},
    } as unknown as BuffsRepository;
    const newerBoat = effect('boat', 35);

    rebuildBuffProjections(
      [
        row(
          'player-buffs',
          '2026-08-01T00:02:00.000Z',
          {
            observedAt: '2026-08-01T00:02:00.000Z',
            effects: [],
          },
          '@gazdazubb',
        ),
        row(
          'boat',
          '2026-08-01T00:03:00.000Z',
          { effects: [newerBoat] },
          '@gazdazubb',
        ),
        row(
          'boat',
          '2026-08-01T00:04:00.000Z',
          { effects: [effect('boat', 5)] },
          '@ortusss',
        ),
      ],
      repository,
    );

    expect(sourceCalls).toEqual([['boat', [newerBoat]]]);
  });
});
