import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { ParsedBuffEffect } from '../../../../shared/protocol/current-buffs.js';
import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { BuffsRepository } from '../buffs-repository.js';

const MAIN = '@gazdazubb';
const BOT = '@teammate_one';
const NOW = new Date('2026-10-22T12:00:00.000Z');

const cooldown = (source: string, value: number): ParsedBuffEffect => ({
  source,
  sourceLabel: source,
  type: 'cooldown',
  value,
  perStackValue: value,
  stackCount: 1,
  validTill: null,
  rawSegment: source,
  usableForCooldown: true,
});

const sources = (repository: BuffsRepository, playerId: string): string[] =>
  repository
    .findAllCurrent(playerId, NOW)
    .map((row) => row.buff_source)
    .sort();

describe('BuffsRepository with several players', () => {
  let db: AppDatabase;
  let repository: BuffsRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new BuffsRepository(db);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test("keeps each player's buffs apart and shares the two-day event", () => {
    repository.replacePlayerProjection(MAIN, [cooldown('equipment:boots', 10)]);
    repository.replacePlayerProjection(BOT, [
      cooldown('equipment:ring', 5),
      cooldown('boat', 20),
    ]);
    repository.replaceTwoDayEventProjection(20);

    expect(sources(repository, MAIN)).toEqual([
      'equipment:boots',
      'two-day-event',
    ]);
    expect(sources(repository, BOT)).toEqual([
      'boat',
      'equipment:ring',
      'two-day-event',
    ]);
    for (const player of [MAIN, BOT])
      expect(
        repository.findCurrent('two-day-event', NOW, player)[0]?.buff_value,
      ).toBe(20);

    repository.replacePlayerProjection(BOT, []);

    expect(sources(repository, MAIN)).toContain('equipment:boots');
  });

  test("a cooked consumable shortens only the cook's cooldown", () => {
    repository.recordConsumableApplication(BOT, {
      mode: 'temporary',
      source: 'consumable:speed-potion',
      observedAt: '2026-10-22T11:50:00.000Z',
      validTill: '2026-10-22T13:00:00.000Z',
      effects: [
        {
          ...cooldown('consumable:speed-potion', 30),
          validTill: '2026-10-22T13:00:00.000Z',
        },
      ],
    });

    expect(sources(repository, MAIN)).toEqual([]);
    expect(sources(repository, BOT)).toHaveLength(1);
  });

  test('leaves out a spot and a consumable begun after the given time', () => {
    const buffs = [{ type: 'cooldown' as const, value: 15 }];
    const catchAt = new Date('2026-10-22T11:50:00.000Z');
    const startedBy = (at: Date): string[] =>
      repository
        .findAllCurrentStartedBy(BOT, at, NOW)
        .map((row) => row.buff_source)
        .sort();
    repository.replacePlayerProjection(BOT, [cooldown('equipment:ring', 8)]);
    repository.confirmArrival(
      BOT,
      'Крижане джерело',
      buffs,
      '2026-10-22T11:51:00.000Z',
    );
    repository.recordConsumableApplication(BOT, {
      mode: 'temporary',
      source: 'consumable:speed-potion',
      observedAt: '2026-10-22T11:52:00.000Z',
      validTill: '2026-10-22T13:00:00.000Z',
      effects: [
        {
          ...cooldown('consumable:speed-potion', 15),
          validTill: '2026-10-22T13:00:00.000Z',
        },
      ],
    });

    expect(startedBy(catchAt)).toEqual(['equipment:ring']);
    expect(startedBy(new Date('2026-10-22T11:53:00.000Z'))).toEqual(
      sources(repository, BOT),
    );
    expect(sources(repository, BOT)).toHaveLength(3);
  });

  test("a player's location lifecycle does not touch another player's", () => {
    const buffs = [{ type: 'cooldown' as const, value: 15 }];
    repository.recordScoutCandidate(
      MAIN,
      'Крижане джерело',
      buffs,
      '2026-10-22T11:55:00.000Z',
    );
    repository.confirmArrival(
      MAIN,
      'Крижане джерело',
      buffs,
      '2026-10-22T11:56:00.000Z',
    );
    repository.confirmArrival(
      BOT,
      'Тиха затока',
      buffs,
      '2026-10-22T11:57:00.000Z',
    );

    repository.endLocation(BOT, '2026-10-22T11:58:00.000Z');

    expect(repository.getLocationState(MAIN, NOW).kind).toBe('active');
    expect(repository.getLocationState(BOT, NOW).kind).toBe('left');
    expect(sources(repository, MAIN)).toEqual(['location']);
    expect(sources(repository, BOT)).toEqual([]);
  });
});
