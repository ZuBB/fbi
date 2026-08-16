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
});
