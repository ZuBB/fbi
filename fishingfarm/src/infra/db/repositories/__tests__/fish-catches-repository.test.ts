import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import {
  FishCatchesRepository,
  type FishCatch,
} from '../fish-catches-repository.js';

const PLAYER = '@gazdazubb';
const AT = '2026-11-01T12:00:00.000Z';
const LATER = '2026-11-01T12:05:00.000Z';

const sazan = (overrides: Partial<FishCatch> = {}): FishCatch => ({
  messageId: 'catch-1',
  playerId: PLAYER,
  emoji: '🐟',
  name: 'Сазан',
  rarity: 'regular',
  fur: 386,
  xp: 34,
  occurredAt: AT,
  ...overrides,
});

describe('FishCatchesRepository', () => {
  let db: AppDatabase;
  let repository: FishCatchesRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new FishCatchesRepository(db);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('counts a retried catch once and the next catch again', () => {
    expect(repository.recordCatch(sazan())).toBe(true);
    expect(repository.recordCatch(sazan())).toBe(false);
    expect(
      repository.recordCatch(
        sazan({ messageId: 'catch-2', fur: 200, xp: 50, occurredAt: LATER }),
      ),
    ).toBe(true);

    expect(repository.list(PLAYER)).toEqual([
      expect.objectContaining({
        fish_name: 'Сазан',
        emoji: '🐟',
        rarity: 'regular',
        count: 2,
        max_fur: 386,
        max_xp: 50,
        last_message_id: 'catch-2',
        created_at: AT,
        updated_at: LATER,
        notes: null,
      }),
    ]);
  });

  test('keeps the highest fur when a catch reads none', () => {
    repository.recordCatch(sazan({ fur: null, xp: null }));
    repository.recordCatch(sazan({ messageId: 'catch-2' }));
    repository.recordCatch(sazan({ messageId: 'catch-3', fur: null }));

    expect(repository.list(PLAYER)[0]).toEqual(
      expect.objectContaining({ count: 3, max_fur: 386, max_xp: 34 }),
    );
  });

  test('keeps a new kind at one catch after its catch message', () => {
    repository.recordCatch(sazan());

    expect(
      repository.recordNewKind(PLAYER, { emoji: '🐟', name: 'Сазан' }, AT),
    ).toBe(false);
    expect(
      repository.recordNewKind(
        PLAYER,
        { emoji: '🌴', name: 'Мангровий Бичок' },
        AT,
      ),
    ).toBe(true);
    expect(repository.counts(PLAYER)).toEqual(
      new Map([
        ['Сазан', 1],
        ['Мангровий Бичок', 1],
      ]),
    );
  });

  test('fills only missing groups and emoji', () => {
    repository.recordCatch(sazan({ emoji: '✨', name: 'Зоряний окунь' }));
    repository.recordNewKind(PLAYER, { emoji: null, name: 'Сом' }, AT);
    repository.fillGroups(
      PLAYER,
      [
        { emoji: '🐟', name: 'Зоряний окунь', group: 'lanterns' },
        { emoji: '🐟', name: 'Сом', group: 'standard' },
        { emoji: '🐟', name: 'Бичок', group: 'standard' },
      ],
      LATER,
    );
    repository.fillGroups(
      PLAYER,
      [{ emoji: '🐠', name: 'Сом', group: 'ep1' }],
      LATER,
    );

    expect(
      repository
        .list(PLAYER)
        .map((row) => [row.fish_name, row.emoji, row.aquarium_group]),
    ).toEqual([
      ['Зоряний окунь', '✨', 'lanterns'],
      ['Сом', '🐟', 'standard'],
    ]);
  });

  test('replaces counts with the seed and marks the player seeded', () => {
    repository.recordCatch(sazan());

    expect(repository.isSeeded(PLAYER)).toBe(false);

    repository.seed(
      PLAYER,
      [
        { emoji: '🐟', name: 'Бичок', group: 'standard', count: 97 },
        { emoji: '🐟', name: 'Сазан', group: 'standard', count: 3 },
      ],
      'estimate',
      LATER,
    );

    expect(repository.isSeeded(PLAYER)).toBe(true);
    expect(repository.isSeeded('@thirdfile')).toBe(false);
    expect(
      repository
        .list(PLAYER)
        .map((row) => [row.fish_name, row.count, row.notes, row.rarity]),
    ).toEqual([
      ['Бичок', 97, 'estimate', null],
      ['Сазан', 3, 'estimate', 'regular'],
    ]);
  });
});
