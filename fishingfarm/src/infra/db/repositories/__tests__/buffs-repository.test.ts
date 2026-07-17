import { afterEach, describe, expect, test } from 'bun:test';
import { BuffsRepository } from '../buffs-repository.js';
import { closeInMemoryDatabase, createInMemoryDatabase } from '../../test-utils.js';
import type { AppDatabase } from '../../client.js';

describe('BuffsRepository', () => {
  test('ends active location buffs immediately', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM buff_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival('Deep water', [{ type: 'money', value: 25 }], '2026-07-12T10:00:00.000Z');

    repository.endLocation('2026-07-12T10:30:00.000Z');

    expect(repository.findCurrent().every((row) => row.buff_value === 0)).toBe(true);
    expect(repository.getLocationState().kind).toBe('ended');
  });
  let db: AppDatabase | null = null;
  afterEach(() => { if (db) closeInMemoryDatabase(db); db = null; });

  test('keeps stable current row ids while arrivals replace values', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM buff_history');
    const repository = new BuffsRepository(db);
    const before = repository.findCurrent();
    repository.confirmArrival('First', [{ type: 'money', value: 25 }], '2026-07-12T10:00:00.000Z');
    repository.confirmArrival('Second', [{ type: 'rareness', value: 10 }], '2026-07-12T11:00:00.000Z');
    const after = repository.findCurrent();
    expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id));
    expect(Object.fromEntries(after.map((row) => [row.buff_type, row.buff_value]))).toEqual({
      rareness: 10, cooldown: 0, money: 0,
    });
    const oldRows = db.$client.query<{ ended_at: string | null }, []>(
      `SELECT ended_at FROM buff_history WHERE spot_name = 'First'`,
    ).all();
    expect(oldRows.every((row) => row.ended_at === '2026-07-12T11:00:00.000Z')).toBe(true);
  });

  test('expires history and zeroes current values', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM buff_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival('Old', [{ type: 'money', value: 25 }], '2026-07-12T10:00:00.000Z');
    expect(repository.getLocationState(new Date('2026-07-12T12:00:00.000Z')).kind).toBe('expired');
    expect(repository.findCurrent().every((row) => row.buff_value === 0)).toBe(true);
  });

  test('restores current values from active history after restart-like drift', () => {
    db = createInMemoryDatabase();
    db.$client.run('DELETE FROM buff_history');
    const repository = new BuffsRepository(db);
    repository.confirmArrival('Active', [{ type: 'cooldown', value: 15 }], '2026-07-12T10:00:00.000Z');
    db.$client.run(`UPDATE current_buffs SET buff_value = 0`);
    expect(repository.getLocationState(new Date('2026-07-12T11:00:00.000Z')).kind).toBe('active');
    expect(repository.findCurrent().find((row) => row.buff_type === 'cooldown')?.buff_value).toBe(15);
  });

  test('rolls back a projection replacement when an insert fails', () => {
    db = createInMemoryDatabase();
    const repository = new BuffsRepository(db);
    repository.replacePlayerProjection([{
      source: 'existing', sourceLabel: 'Existing', type: 'money', value: 10,
      perStackValue: 10, stackCount: 1, validTill: null, rawSegment: 'existing',
      usableForCooldown: false,
    }]);

    expect(() => repository.replacePlayerProjection([
      { source: 'duplicate', sourceLabel: 'Duplicate', type: 'money', value: 20,
        perStackValue: 20, stackCount: 1, validTill: null, rawSegment: 'first',
        usableForCooldown: false },
      { source: 'duplicate', sourceLabel: 'Duplicate', type: 'money', value: 30,
        perStackValue: 30, stackCount: 1, validTill: null, rawSegment: 'second',
        usableForCooldown: false },
    ])).toThrow();

    expect(repository.findAllCurrent().filter(
      (row): boolean => row.buff_source === 'player-summary:existing',
    )).toEqual([
      expect.objectContaining({ buff_source: 'player-summary:existing', buff_value: 10 }),
    ]);
  });
});
