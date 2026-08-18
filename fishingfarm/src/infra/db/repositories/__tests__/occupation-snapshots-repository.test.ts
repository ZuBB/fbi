import { afterEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { OccupationSnapshotsRepository } from '../occupation-snapshots-repository.js';

describe('OccupationSnapshotsRepository', () => {
  let db: AppDatabase | null = null;

  afterEach(() => {
    if (db) closeInMemoryDatabase(db);
    db = null;
  });

  test('replaces the primary occupation and conditionally deletes it', () => {
    db = createInMemoryDatabase();
    const repository = new OccupationSnapshotsRepository(db);
    repository.upsert({
      player: 'gazdazubb',
      type: 'primary',
      occupationName: 'sailing',
      startedAt: '2026-07-27T18:00:00.000Z',
      finishingAt: null,
    });
    repository.upsert({
      player: 'gazdazubb',
      type: 'primary',
      occupationName: 'gathering',
      startedAt: '2026-07-27T18:54:22.588Z',
      finishingAt: '2026-07-27T20:54:22.588Z',
    });

    expect(repository.findAll()).toEqual([
      {
        player: 'gazdazubb',
        type: 'primary',
        occupation_name: 'gathering',
        started_at: '2026-07-27T18:54:22.588Z',
        finishing_at: '2026-07-27T20:54:22.588Z',
      },
    ]);
    repository.deleteMatching('gazdazubb', 'primary', 'digging');
    expect(repository.findAll()).toHaveLength(1);
    repository.deleteMatching('gazdazubb', 'primary', 'gathering');
    expect(repository.findAll()).toEqual([]);
  });

  test('enforces type and occupation constraints', () => {
    db = createInMemoryDatabase();
    expect(() =>
      db?.$client.run(`INSERT INTO occupation_snapshots
        (player, type, occupation_name) VALUES ('player', 'other', 'sailing')`),
    ).toThrow();
    expect(() =>
      db?.$client.run(`INSERT INTO occupation_snapshots
        (player, type, occupation_name) VALUES ('player', 'primary', 'sleeping')`),
    ).toThrow();
  });

  test('returns only an effective primary occupation', () => {
    db = createInMemoryDatabase();
    const repository = new OccupationSnapshotsRepository(db);
    repository.upsert({
      player: 'gazdazubb',
      type: 'primary',
      occupationName: 'digging',
      startedAt: '2026-08-18T10:00:00.000Z',
      finishingAt: '2026-08-18T10:30:00.000Z',
    });

    expect(
      repository.findEffectivePrimary(
        'gazdazubb',
        new Date('2026-08-18T10:20:00.000Z'),
      )?.occupation_name,
    ).toBe('digging');
    expect(
      repository.findEffectivePrimary(
        'gazdazubb',
        new Date('2026-08-18T10:30:00.000Z'),
      ),
    ).toBeNull();
  });
});
