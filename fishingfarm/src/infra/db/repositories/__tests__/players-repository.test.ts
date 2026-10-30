import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { PlayersRepository } from '../players-repository.js';

describe('PlayersRepository', () => {
  let db: AppDatabase;
  let repository: PlayersRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new PlayersRepository(db);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('keys players by @login and makes the first one main', () => {
    const first = repository.ensure({
      login: '@GazdaZubb',
      twitchUserId: '1392174604',
    });
    const second = repository.ensure({
      login: 'teammate_one',
      twitchUserId: '9000000001',
    });

    expect(first).toEqual({
      id: '@gazdazubb',
      login: 'gazdazubb',
      twitchUserId: '1392174604',
      isMain: true,
      enabled: true,
    });
    expect(second.isMain).toBe(false);
    expect(repository.findMain()?.id).toBe('@gazdazubb');
  });

  test('moves the main player only when asked', () => {
    repository.ensure({ login: 'gazdazubb', twitchUserId: '1' });
    repository.ensure({ login: 'teammate_one', twitchUserId: '2' });

    repository.ensure({ login: 'gazdazubb', twitchUserId: '1' });
    expect(repository.findMain()?.id).toBe('@gazdazubb');

    repository.ensure({
      login: 'teammate_one',
      twitchUserId: '2',
      isMain: true,
    });
    expect(repository.findMain()?.id).toBe('@teammate_one');
    expect(repository.findById('@gazdazubb')?.isMain).toBe(false);
  });

  test('finds players by login with or without @', () => {
    repository.ensure({ login: 'gazdazubb', twitchUserId: '1' });

    expect(repository.findByLogin('@GazdaZubb')?.id).toBe('@gazdazubb');
    expect(repository.findByLogin('gazdazubb')?.id).toBe('@gazdazubb');
    expect(repository.findByLogin('@somebody')).toBeNull();
    expect(repository.findByLogin(null)).toBeNull();
  });

  test('lists only enabled players for the runtimes', () => {
    repository.ensure({ login: 'gazdazubb', twitchUserId: '1' });
    repository.ensure({ login: 'teammate_one', twitchUserId: '2' });

    repository.setEnabled('@teammate_one', false);

    expect(repository.listEnabled().map((player) => player.id)).toEqual([
      '@gazdazubb',
    ]);
    expect(repository.list()).toHaveLength(2);
  });
});
