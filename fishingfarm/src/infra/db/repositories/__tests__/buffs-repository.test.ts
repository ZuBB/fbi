import { afterEach, describe, expect, test } from 'bun:test';

import type { ParsedBuffEffect } from '../../../../shared/protocol/current-buffs.js';
import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { BuffsRepository } from '../buffs-repository.js';

const PLAYER = '@gazdazubb';

const playerEffect = (source: string): ParsedBuffEffect => ({
  source,
  sourceLabel: source,
  type: 'money',
  value: 10,
  perStackValue: 10,
  stackCount: source.includes('rare-elixir') ? 2 : 1,
  validTill: null,
  rawSegment: source,
  usableForCooldown: false,
});

describe('BuffsRepository', () => {
  test('tracks scouted candidates through ignore and confirmation', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.recordScoutCandidate(
      PLAYER,
      'Ignored',
      [{ type: 'money', value: 5 }],
      '2026-07-12T09:00:00.000Z',
    );
    repository.ignoreScoutCandidate(PLAYER, '2026-07-12T09:00:00.000Z');
    repository.recordScoutCandidate(
      PLAYER,
      'Confirmed',
      [
        { type: 'cooldown', value: 15 },
        { type: 'rareness', value: 5 },
      ],
      '2026-07-12T10:00:00.000Z',
    );
    repository.confirmArrival(
      PLAYER,
      'Confirmed',
      [
        { type: 'cooldown', value: 15 },
        { type: 'rareness', value: 5 },
      ],
      '2026-07-12T10:01:00.000Z',
    );

    expect(
      db.$client
        .query<
          {
            buffs: string;
            spot_name: string;
            started_at: string;
            status: string;
          },
          []
        >(
          `SELECT buffs, spot_name, started_at, status
          FROM scouted_spots_history ORDER BY id`,
        )
        .all(),
    ).toEqual([
      {
        spot_name: 'Ignored',
        buffs: JSON.stringify([{ type: 'money', value: 5 }]),
        started_at: '2026-07-12T09:00:00.000Z',
        status: 'ignored',
      },
      {
        spot_name: 'Confirmed',
        buffs: JSON.stringify([
          { type: 'cooldown', value: 15 },
          { type: 'rareness', value: 5 },
        ]),
        started_at: '2026-07-12T10:01:00.000Z',
        status: 'active',
      },
    ]);
  });

  test('reconciles stale scout candidates only on a location write', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.recordScoutCandidate(
      PLAYER,
      'Timed out',
      [{ type: 'money', value: 5 }],
      '2026-07-12T10:00:00.000Z',
    );

    repository.getLocationState(PLAYER, new Date('2026-07-12T10:03:00.000Z'));

    expect(
      db.$client
        .query<{ status: string }, []>(
          `SELECT status FROM scouted_spots_history WHERE spot_name = 'Timed out'`,
        )
        .get()?.status,
    ).toBe('scouted');

    repository.recordScoutCandidate(
      PLAYER,
      'Next',
      [{ type: 'rareness', value: 5 }],
      '2026-07-12T10:04:00.000Z',
    );

    expect(
      db.$client
        .query<{ status: string }, []>(
          `SELECT status FROM scouted_spots_history WHERE spot_name = 'Timed out'`,
        )
        .get()?.status,
    ).toBe('ignored');
  });

  test('ends active location buffs immediately', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival(
      PLAYER,
      'Deep water',
      [{ type: 'money', value: 25 }],
      '2026-07-12T10:00:00.000Z',
    );

    repository.endLocation(PLAYER, '2026-07-12T10:30:00.000Z');

    expect(
      repository.findCurrent('location', new Date('2026-07-12T10:30:00.000Z')),
    ).toEqual([]);
    expect(repository.getLocationState(PLAYER).kind).toBe('left');
  });
  let db: AppDatabase | null = null;
  afterEach(() => {
    if (db) closeInMemoryDatabase(db);
    db = null;
  });

  test('keeps only nonzero current location buffs as arrivals replace values', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival(
      PLAYER,
      'First',
      [{ type: 'money', value: 25 }],
      '2026-07-12T10:00:00.000Z',
    );
    repository.confirmArrival(
      PLAYER,
      'Second',
      [
        { type: 'rareness', value: 10 },
        { type: 'money', value: 0 },
      ],
      '2026-07-12T11:00:00.000Z',
    );
    const now = new Date('2026-07-12T11:30:00.000Z');
    const after = repository.findCurrent('location', now);
    expect(after.map((row) => [row.buff_source, row.buff_type])).toEqual([
      ['location', 'rareness'],
    ]);
    expect(after.every((row) => row.buff_operation === 'percent')).toBe(true);
    expect(
      Object.fromEntries(after.map((row) => [row.buff_type, row.buff_value])),
    ).toEqual({
      rareness: 10,
    });
    const oldRows = db.$client
      .query<{ status: string }, []>(
        `SELECT status FROM scouted_spots_history WHERE spot_name = 'First'`,
      )
      .all();
    expect(oldRows.every((row) => row.status === 'left')).toBe(true);
    expect(
      repository
        .findAllCurrent(PLAYER, now)
        .filter((row) => row.buff_source === 'location'),
    ).toEqual(after);
  });

  test('expires history and zeroes current values', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival(
      PLAYER,
      'Old',
      [{ type: 'money', value: 25 }],
      '2026-07-12T10:00:00.000Z',
    );
    expect(
      repository.getLocationState(PLAYER, new Date('2026-07-12T12:00:00.000Z'))
        .kind,
    ).toBe('expired');
    expect(
      repository.findCurrent('location', new Date('2026-07-12T12:00:00.000Z')),
    ).toEqual([]);
    expect(
      db.$client
        .query<{ status: string }, []>(`
          SELECT status FROM scouted_spots_history WHERE spot_name = 'Old'
        `)
        .get()?.status,
    ).toBe('active');
    expect(
      db.$client
        .query<{ count: number }, []>(`SELECT count(*) AS count
          FROM buffs_snapshot WHERE buff_source = 'location'`)
        .get()?.count,
    ).toBe(0);
  });

  test('restores current values from active history after restart-like drift', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival(
      PLAYER,
      'Active',
      [{ type: 'cooldown', value: 15 }],
      '2026-07-12T10:00:00.000Z',
    );
    db.$client.run(`DELETE FROM buffs_snapshot`);
    expect(
      repository.getLocationState(PLAYER, new Date('2026-07-12T11:00:00.000Z'))
        .kind,
    ).toBe('active');
    expect(
      repository
        .findCurrent('location', new Date('2026-07-12T11:00:00.000Z'))
        .find((row) => row.buff_type === 'cooldown')?.buff_value,
    ).toBe(15);
  });

  test('uses the newest terminal location record', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM scouted_spots_history');
    db.$client.run(`INSERT INTO scouted_spots_history
      (player, spot_name, buffs, started_at, status) VALUES
      ('@gazdazubb', 'Malformed active', '[{"type":"money","value":25}]',
       '2026-07-12T10:00:00.000Z', 'active'),
      ('@gazdazubb', 'Newer left', '[]', '2026-07-12T10:30:00.000Z', 'left')`);
    const repository = new BuffsRepository(db);
    const now = new Date('2026-07-12T11:00:00.000Z');

    expect(repository.getLocationState(PLAYER, now).kind).toBe('left');
    expect(repository.findCurrent('location', now)).toEqual([]);
  });

  test('rolls back a projection replacement when an insert fails', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    repository.replacePlayerProjection(PLAYER, [
      {
        source: 'existing',
        sourceLabel: 'Existing',
        type: 'money',
        value: 10,
        perStackValue: 10,
        stackCount: 1,
        validTill: null,
        rawSegment: 'existing',
        usableForCooldown: false,
      },
    ]);

    expect(() =>
      repository.replacePlayerProjection(PLAYER, [
        {
          source: 'duplicate',
          sourceLabel: 'Duplicate',
          type: 'money',
          value: 20,
          perStackValue: 20,
          stackCount: 1,
          validTill: null,
          rawSegment: 'first',
          usableForCooldown: false,
        },
        {
          source: 'duplicate',
          sourceLabel: 'Duplicate',
          type: 'money',
          value: 30,
          perStackValue: 30,
          stackCount: 1,
          validTill: null,
          rawSegment: 'second',
          usableForCooldown: false,
        },
      ]),
    ).toThrow();

    expect(
      repository
        .findAllCurrent(PLAYER)
        .filter((row): boolean => row.buff_source === 'existing'),
    ).toEqual([
      expect.objectContaining({ buff_source: 'existing', buff_value: 10 }),
    ]);
  });

  test('takes the boat from the latest player summary', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    const boatRows = (): unknown[] =>
      repository
        .findAllCurrent(PLAYER)
        .filter((row): boolean => row.buff_source === 'boat');
    repository.replacePlayerProjection(PLAYER, [
      { ...playerEffect('boat'), type: 'cooldown', value: 25 },
    ]);

    repository.replacePlayerProjection(PLAYER, [
      { ...playerEffect('boat'), type: 'cooldown', value: 8, perStackValue: 8 },
      playerEffect('equipment:ring'),
    ]);

    expect(boatRows()).toEqual([
      expect.objectContaining({ buff_type: 'cooldown', buff_value: 8 }),
    ]);

    // A summary taken ashore lists no boat.
    repository.replacePlayerProjection(PLAYER, [
      playerEffect('equipment:ring'),
    ]);

    expect(boatRows()).toEqual([]);
  });

  test('uses domain-specific player buff source names', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);

    repository.replacePlayerProjection(PLAYER, [
      playerEffect('consumable:rare-elixir'),
      playerEffect('rod'),
      playerEffect('prestige'),
      playerEffect('pet:duck'),
      playerEffect('tool:gathering'),
      playerEffect('tool:mine'),
    ]);

    expect(
      repository.findAllCurrent(PLAYER).map((row) => row.buff_source),
    ).toEqual(
      expect.arrayContaining([
        'equipment:rod',
        'profile:prestige',
        'pet:duck',
        'tool:gathering',
        'tool:mine',
      ]),
    );
    expect(
      repository
        .findAllCurrent(PLAYER)
        .some((row) => row.buff_source.startsWith('recipes:')),
    ).toBe(false);
    expect(
      repository
        .findAllCurrent(PLAYER)
        .some((row) => row.buff_source.startsWith('player-summary:')),
    ).toBe(false);
  });

  test('does not treat summary consumable durations as player projection data', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    const effects = [
      playerEffect('consumable:rare-elixir'),
      playerEffect('rod'),
    ];

    repository.replacePlayerProjection(PLAYER, effects);

    expect(repository.findPlayerProjection(PLAYER)).toEqual([
      {
        buff_source: 'equipment:rod',
        buff_type: 'money',
        buff_operation: 'percent',
        buff_value: 10,
      },
    ]);
  });

  test('does not store zero-valued player buffs', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);

    repository.replacePlayerProjection(PLAYER, [
      { ...playerEffect('rod'), value: 0, perStackValue: 0 },
    ]);
    repository.replaceSourceProjection(PLAYER, 'boat', [
      { ...playerEffect('boat'), value: 0, perStackValue: 0 },
    ]);

    expect(repository.findPlayerProjection(PLAYER)).toEqual([]);
  });

  test('deletes legacy consumable snapshots without touching other buffs', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value) VALUES
      ('recipes:meal:carrot-soup', 'xp', 'percent', 10),
      ('recipes:potion:speed-potion', 'cooldown', 'percent', 15),
      ('equipment:rod', 'rareness', 'percent', 20)`);

    repository.deleteLegacyConsumableSnapshots();

    expect(repository.findAllCurrent(PLAYER)).toEqual([
      {
        buff_source: 'equipment:rod',
        buff_type: 'rareness',
        buff_operation: 'percent',
        buff_value: 20,
      },
    ]);
  });

  test('projects consumable history using recorded validity', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    const oldStack = {
      ...playerEffect('consumable:speed-potion'),
      type: 'cooldown' as const,
      value: 15,
      perStackValue: 15,
      validTill: '2026-08-01T10:40:00.000Z',
    };
    const newStack = {
      ...oldStack,
      value: 30,
      stackCount: 2,
      validTill: '2026-08-01T15:00:00.000Z',
    };

    repository.recordConsumableApplication(PLAYER, {
      mode: 'temporary',
      source: 'consumable:speed-potion',
      observedAt: '2026-08-01T10:00:00.000Z',
      validTill: oldStack.validTill,
      effects: [oldStack],
    });
    repository.recordConsumableApplication(PLAYER, {
      mode: 'temporary',
      source: 'consumable:speed-potion',
      observedAt: '2026-08-01T10:41:00.000Z',
      validTill: newStack.validTill,
      effects: [newStack],
    });

    expect(
      db.$client
        .query<{ count: number }, []>(`SELECT count(*) AS count
          FROM buffs_snapshot
          WHERE buff_source LIKE 'recipes:%'`)
        .get()?.count,
    ).toBe(0);

    expect(
      repository
        .findAllCurrent(PLAYER, new Date('2026-08-01T10:41:00.000Z'))
        .filter((row) =>
          row.buff_source.startsWith('recipes:potion:speed-potion'),
        ),
    ).toHaveLength(2);
    expect(
      repository
        .findAllCurrent(PLAYER, new Date('2026-08-01T10:41:00.000Z'))
        .filter((row) => row.buff_source.includes('speed-potion'))
        .map((row) => row.buff_source),
    ).toEqual([
      'recipes:potion:speed-potion:application-2:stack-1',
      'recipes:potion:speed-potion:application-3:stack-2',
    ]);
    expect(
      db.$client
        .query<
          { expires_at: string; started_at: string },
          []
        >(`SELECT started_at, expires_at FROM cooked_consumables_history
          ORDER BY started_at`)
        .all(),
    ).toEqual([
      {
        started_at: '2026-08-01T10:00:00.000Z',
        expires_at: '2026-08-01T10:40:00.000Z',
      },
      {
        started_at: '2026-08-01T10:41:00.000Z',
        expires_at: '2026-08-01T15:00:00.000Z',
      },
      {
        started_at: '2026-08-01T10:41:00.000Z',
        expires_at: '2026-08-01T15:00:00.000Z',
      },
    ]);
    expect(
      repository
        .findAllCurrent(PLAYER, new Date('2026-08-01T15:00:00.000Z'))
        .filter((row) => row.buff_source.includes('speed-potion')),
    ).toHaveLength(0);
    expect(
      db.$client
        .query<{ count: number }, []>(`SELECT count(*) AS count
          FROM cooked_consumables_history`)
        .get()?.count,
    ).toBe(3);
    expect(
      repository
        .findAllCurrent(PLAYER, new Date('2026-08-01T15:41:00.000Z'))
        .some((row) => row.buff_source.includes('speed-potion')),
    ).toBe(false);
  });

  test('stores both concrete amulet yield effects', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);

    repository.replaceSourceProjection(PLAYER, 'equipment:amulet', [
      {
        ...playerEffect('equipment:amulet'),
        type: 'gathering-yield',
        value: 15,
        perStackValue: 15,
      },
      {
        ...playerEffect('equipment:amulet'),
        type: 'mining-yield',
        value: 15,
        perStackValue: 15,
      },
    ]);

    expect(
      repository.findCurrent('equipment:amulet').map((row) => ({
        type: row.buff_type,
        value: row.buff_value,
      })),
    ).toEqual([
      { type: 'gathering-yield', value: 15 },
      { type: 'mining-yield', value: 15 },
    ]);
  });
});
