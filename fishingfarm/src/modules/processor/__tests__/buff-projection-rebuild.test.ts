import { describe, expect, test } from 'bun:test';

import type { BuffsRepository } from '../../../infra/db/index.js';
import type { StatesTable } from '../../../infra/db/schema.js';
import type { SourceBuffsState } from '../../../shared/protocol/current-buffs.js';
import { rebuildBuffProjections } from '../buff-projection-rebuild.js';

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
  test('keeps temporary consumables history-backed during startup rebuild', () => {
    const playerEffects = [
      effect('boat', 30),
      effect('consumable:speed-potion', 60),
    ];
    const sourceCalls: Array<[string, unknown[]]> = [];
    let deletedLegacyConsumables = false;
    const repository = {
      deleteLegacyConsumableSnapshots: (): void => {
        deletedLegacyConsumables = true;
      },
      replacePlayerProjection: (playerId: string, effects: unknown[]): void => {
        expect(playerId).toBe('@gazdazubb');
        expect(effects).toEqual(playerEffects);
      },
      replaceSourceProjection: (
        playerId: string,
        source: string,
        effects: unknown[],
      ): void => {
        expect(playerId).toBe('@gazdazubb');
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
      ['@gazdazubb'],
    );

    expect(deletedLegacyConsumables).toBe(true);
    // The summary carries the boat; stored boat details are not projected.
    expect(sourceCalls).toEqual([]);
  });

  test('applies target-player source states that are newer than the summary', () => {
    const sourceCalls: Array<[string, unknown[]]> = [];
    const repository = {
      deleteLegacyConsumableSnapshots: (): void => {},
      replacePlayerProjection: (): void => {},
      replaceSourceProjection: (
        playerId: string,
        source: string,
        effects: unknown[],
      ): void => {
        expect(playerId).toBe('@gazdazubb');
        sourceCalls.push([source, effects]);
      },
      replaceTwoDayEventProjection: (): void => {},
    } as unknown as BuffsRepository;
    const newerBoots = effect('equipment:boots', 35);
    const boughtBoots = (
      changedAt: string,
      boots: SourceBuffsState['effects'][number],
      player: string,
    ): StatesTable =>
      row(
        'source-buffs:equipment:boots',
        changedAt,
        {
          mode: 'replace',
          source: 'equipment:boots',
          observedAt: changedAt,
          validTill: null,
          effects: [boots],
        },
        player,
      );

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
        boughtBoots('2026-08-01T00:03:00.000Z', newerBoots, '@gazdazubb'),
        boughtBoots(
          '2026-08-01T00:04:00.000Z',
          effect('equipment:boots', 5),
          '@ortusss',
        ),
      ],
      repository,
      ['@gazdazubb'],
    );

    expect(sourceCalls).toEqual([['equipment:boots', [newerBoots]]]);
  });

  test.each([
    ['the stated cut', { name: 'Штиль', cooldownPercent: 20 }, 20],
    ['30% for a state stored without one', { name: 'Штиль' }, 30],
    ['nothing for another event', { name: 'Шторм' }, null],
  ])('projects the two-day event with %s', (_, event, expected) => {
    const calls: Array<number | null> = [];
    const repository = {
      deleteLegacyConsumableSnapshots: (): void => {},
      replaceTwoDayEventProjection: (percent: number | null): void => {
        calls.push(percent);
      },
    } as unknown as BuffsRepository;

    rebuildBuffProjections(
      [
        row('two-day-event', '2026-11-06T16:55:25.925Z', {
          ...event,
          observedAt: '2026-11-06T16:55:25.925Z',
          validTill: '2026-11-06T23:59:25.925Z',
        }),
      ],
      repository,
      [],
    );

    expect(calls).toEqual([expected]);
  });
});
