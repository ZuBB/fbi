import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { asc } from 'drizzle-orm';

import type { AppDatabase } from '../../client.js';
import { fishKinds } from '../../schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import {
  FishCatchesRepository,
  type FishCatch,
} from '../fish-catches-repository.js';

const PLAYER = '@gazdazubb';
const OTHER = '@linenmornings';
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

  const kindNames = (): string[] =>
    db
      .select({ name: fishKinds.name })
      .from(fishKinds)
      .orderBy(asc(fishKinds.id))
      .all()
      .map((kind) => kind.name);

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
    expect(
      repository.list(PLAYER).map((row) => [row.fish_name, row.count]),
    ).toEqual([
      ['Мангровий Бичок', 1],
      ['Сазан', 1],
    ]);
  });

  test('fills only missing groups and emoji', () => {
    repository.recordCatch(sazan({ emoji: '✨', name: 'Зоряний окунь' }));
    repository.recordNewKind(PLAYER, { emoji: null, name: 'Сом' }, AT);
    repository.fillGroups(
      [
        { emoji: '🐟', name: 'Зоряний окунь', group: 'lanterns' },
        { emoji: '🐟', name: 'Сом', group: 'standard' },
        { emoji: '🐟', name: 'Бичок', group: 'standard' },
      ],
      LATER,
    );
    repository.fillGroups([{ emoji: '🐠', name: 'Сом', group: 'ep1' }], LATER);

    expect(
      repository
        .list(PLAYER)
        .map((row) => [row.fish_name, row.emoji, row.aquarium_group]),
    ).toEqual([
      ['Зоряний окунь', '✨', 'lanterns'],
      ['Сом', '🐟', 'standard'],
    ]);
    expect(kindNames()).toEqual([
      'generic_fish',
      'trash',
      'Зоряний окунь',
      'Сом',
    ]);
  });

  test('keeps a kind’s rarity when a catch has none', () => {
    repository.recordCatch(sazan());
    repository.recordCatch(
      sazan({ messageId: 'catch-2', playerId: OTHER, rarity: null }),
    );

    expect(repository.list(OTHER)).toEqual([
      expect.objectContaining({ fish_name: 'Сазан', rarity: 'regular' }),
    ]);
  });

  test('shares a kind between players and counts each player apart', () => {
    repository.recordCatch(sazan());
    repository.recordCatch(
      sazan({ messageId: 'catch-2', playerId: OTHER, rarity: 'rare' }),
    );

    expect(kindNames()).toEqual(['generic_fish', 'trash', 'Сазан']);
    expect(repository.list(PLAYER)).toEqual([
      expect.objectContaining({ fish_name: 'Сазан', rarity: 'rare', count: 1 }),
    ]);
    expect(repository.list(OTHER)).toEqual([
      expect.objectContaining({ fish_name: 'Сазан', rarity: 'rare', count: 1 }),
    ]);
  });
});
