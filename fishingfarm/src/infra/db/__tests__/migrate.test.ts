import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, test } from 'bun:test';

import {
  closeDatabase,
  createDrizzleDatabase,
  type AppDatabase,
} from '../client.js';
import {
  getPendingDatabaseMigrationNames,
  runDatabaseMigrations,
} from '../migrate.js';

const hasTable = (sqlite: Database, tableName: string): boolean => {
  return (
    sqlite
      .query<{ name: string }, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?1
    `)
      .get(tableName) !== null
  );
};

const hasView = (sqlite: Database, viewName: string): boolean => {
  return (
    sqlite
      .query<{ name: string }, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'view'
        AND name = ?1
    `)
      .get(viewName) !== null
  );
};

const getIndexNames = (sqlite: Database, tableName: string): string[] => {
  return sqlite
    .query<{ name: string }, []>(`PRAGMA index_list(${tableName})`)
    .all()
    .map((row): string => row.name);
};

const getColumnNames = (sqlite: Database, tableName: string): string[] => {
  return sqlite
    .query<{ name: string }, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row): string => row.name);
};

const getPrimaryKeyColumns = (
  sqlite: Database,
  tableName: string,
): string[] => {
  return sqlite
    .query<{ name: string; pk: number }, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .filter((row): boolean => row.pk > 0)
    .toSorted((left, right): number => left.pk - right.pk)
    .map((row): string => row.name);
};

const trashObservation = (id: string, player: string, at: string): string =>
  `('${id}', '${player}', 'game', 'caught-trash', 'витягнув 🥾', '${at}', '${at}')`;

describe('runDatabaseMigrations', (): void => {
  let db: AppDatabase | null = null;

  afterEach((): void => {
    if (db) {
      closeDatabase(db);
      db = null;
    }
  });

  test('creates the current schema for a clean database', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'chat_messages')).toBe(false);
    expect(hasTable(db.$client, 'auth_credentials')).toBe(true);
    for (const legacyTable of [
      'emergency_outgoing_messages',
      'occupation_snapshots',
      'outgoing_messages',
      'scheduled_actions',
      'timed_series_state',
    ]) {
      expect(hasTable(db.$client, legacyTable)).toBe(false);
    }
    expect(hasTable(db.$client, 'goods')).toBe(true);
    expect(hasTable(db.$client, 'goods_catalog')).toBe(true);
    expect(hasTable(db.$client, 'goods_catalog_candidates')).toBe(true);
    expect(hasTable(db.$client, 'weather_history')).toBe(true);
    expect(hasTable(db.$client, 'weather_condition_stats')).toBe(true);
    expect(hasTable(db.$client, 'weather_buff_stats')).toBe(true);
    expect(getColumnNames(db.$client, 'fish_kinds')).toEqual([
      'id',
      'name',
      'emoji',
      'aquarium_group',
      'rarity',
      'created_at',
      'updated_at',
    ]);
    expect(getColumnNames(db.$client, 'fish_catches')).toEqual([
      'player_id',
      'fish_id',
      'count',
      'max_fur',
      'max_xp',
      'notes',
      'last_message_id',
      'created_at',
      'updated_at',
    ]);
    expect(getColumnNames(db.$client, 'bad_catches')).toEqual([
      'id',
      'message_id',
      'player_login',
      'player_id',
      'penalty',
      'variant',
      'mute_seconds',
      'cooldown_multiplier',
      'text',
      'occurred_at',
      'created_at',
    ]);
    expect(getColumnNames(db.$client, 'mute_probes')).toEqual([
      'id',
      'bad_catch_id',
      'player_id',
      'stage',
      'outgoing_command_id',
      'scheduled_at',
      'expires_at',
      'outcome',
      'attempted_at',
      'remaining_seconds',
      'measured_mute_seconds',
      'twitch_message',
      'resolved_at',
      'created_at',
    ]);
    expect(getColumnNames(db.$client, 'twitch_timeouts')).toEqual([
      'id',
      'target_login',
      'target_user_id',
      'player_id',
      'kind',
      'duration_seconds',
      'occurred_at',
      'observed_by_player_id',
      'recorded_at',
    ]);
    expect(getColumnNames(db.$client, 'profile_reconciliations')).toEqual([
      'id',
      'message_id',
      'player_id',
      'replied_at',
      'previous_message_id',
      'previous_replied_at',
      'estimated_level',
      'estimated_prestige_level',
      'estimated_extended_prestige_level',
      'estimated_xp',
      'level',
      'prestige_level',
      'extended_prestige_level',
      'xp',
      'xp_gap',
      'shown_xp',
      'xp_book_active',
      'events',
      'created_at',
      'suspects',
    ]);
    expect(hasTable(db.$client, 'buff_history')).toBe(false);
    expect(hasTable(db.$client, 'scouted_spots_history')).toBe(true);
    expect(hasTable(db.$client, 'cooked_consumables_history')).toBe(true);
    expect(getColumnNames(db.$client, 'scouted_spots_history')).toEqual([
      'id',
      'spot_name',
      'buffs',
      'started_at',
      'status',
      'player',
    ]);
    expect(getColumnNames(db.$client, 'cooked_consumables_history')).toEqual([
      'id',
      'consumable_kind',
      'recipe_id',
      'buff_type',
      'buff_value',
      'stack_index',
      'started_at',
      'expires_at',
      'player',
    ]);
    expect(hasView(db.$client, 'buffs_projection')).toBe(true);
    expect(getIndexNames(db.$client, 'cooked_consumables_history')).toContain(
      'cooked_consumables_history_expires_at_idx',
    );
    expect(() =>
      db?.$client.run(`INSERT INTO scouted_spots_history
        (spot_name, buffs, started_at, status)
        VALUES ('Invalid', 'not-json', '2026-08-18T10:00:00.000Z', 'scouted')`),
    ).toThrow();
    expect(hasTable(db.$client, 'states')).toBe(false);
    expect(hasTable(db.$client, 'inventory')).toBe(true);
    expect(getColumnNames(db.$client, 'scheduler_pauses')).toContain('scope');
    expect(getColumnNames(db.$client, 'weather_history')).toEqual([
      'interval',
      'details',
      'is_blank',
    ]);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
    expect(getColumnNames(db.$client, 'goods')).toContain('internal_name');
    expect(getColumnNames(db.$client, 'goods')).not.toContain('name');
    expect(getColumnNames(db.$client, 'goods_catalog')[0]).toBe('id');
    expect(getColumnNames(db.$client, 'goods_catalog')).toContain('note');
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'first_seen_in',
    );
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'note',
    );
    expect(hasTable(db.$client, 'current_buffs')).toBe(false);
    expect(getColumnNames(db.$client, 'buffs_snapshot')).toEqual([
      'player',
      'buff_source',
      'buff_type',
      'buff_operation',
      'buff_value',
    ]);
    expect(getPrimaryKeyColumns(db.$client, 'buffs_snapshot')).toEqual([
      'player',
      'buff_source',
      'buff_type',
    ]);
    expect(
      db.$client
        .query<{ count: number }, []>(`
        SELECT count(*) AS count FROM buffs_snapshot
        WHERE buff_source = 'location'
      `)
        .get()?.count,
    ).toBe(0);
    expect(
      db.$client
        .query<{ spot_name: string }, []>(`
        SELECT spot_name FROM scouted_spots_history
        ORDER BY started_at DESC LIMIT 1
      `)
        .get()?.spot_name,
    ).toBe('Затонулий корабель');

    runDatabaseMigrations(db);
    expect(hasTable(db.$client, 'buff_history')).toBe(false);
    expect(hasTable(db.$client, 'current_buffs')).toBe(false);
  });

  test('reports pending migrations without modifying the database', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    const pending = getPendingDatabaseMigrationNames(db);

    expect(pending.length).toBeGreaterThan(0);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(false);

    runDatabaseMigrations(db);

    expect(getPendingDatabaseMigrationNames(db)).toEqual([]);
  });

  test('migrates legacy history timestamps into current history shapes', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name >= '20260818120000_history_lifecycle_statuses'`);
    // The view comes from a later migration; newer SQLite refuses the table rename while it exists.
    db.$client.run('DROP VIEW buffs_projection');
    db.$client.run('DROP TABLE cooked_consumables_history');
    db.$client.run('DROP TABLE scouted_spots_history');
    db.$client.run(`CREATE TABLE cooked_consumables_history (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      consumable_kind text NOT NULL,
      recipe_id text NOT NULL,
      buff_type text NOT NULL,
      buff_value integer NOT NULL,
      stack_index integer DEFAULT 1 NOT NULL,
      applied_at text NOT NULL,
      expires_at text NOT NULL
    )`);
    db.$client.run(`INSERT INTO cooked_consumables_history
      (consumable_kind, recipe_id, buff_type, buff_value, stack_index,
       applied_at, expires_at) VALUES
      ('meal', 'carrot-soup', 'money', 12, 1,
       datetime('now', '-1 hour'), datetime('now', '+1 hour')),
      ('potion', 'luck-potion', 'rareness', 15, 1,
       datetime('now', '-6 hours'), datetime('now', '-1 hour'))`);
    db.$client.run(`CREATE TABLE scouted_spots_history (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      spot_name text NOT NULL,
      buff_type text NOT NULL,
      buff_value integer NOT NULL,
      arrived_at text NOT NULL,
      ended_at text
    )`);
    db.$client.run(`INSERT INTO scouted_spots_history
      (spot_name, buff_type, buff_value, arrived_at, ended_at) VALUES
      ('Active', 'money', 10, datetime('now', '-1 hour'), NULL),
      ('Active', 'rareness', 5, datetime('now', '-1 hour'), NULL),
      ('Expired open', 'money', 10, datetime('now', '-3 hours'), NULL),
      ('Expired closed', 'money', 10, datetime('now', '-4 hours'),
       datetime('now', '-2 hours')),
      ('Left', 'money', 10, datetime('now', '-1 hour'),
       datetime('now', '-30 minutes'))`);

    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<{ duration_seconds: number; recipe_id: string }, []>(
          `SELECT recipe_id,
            unixepoch(expires_at) - unixepoch(started_at) AS duration_seconds
          FROM cooked_consumables_history
          ORDER BY recipe_id`,
        )
        .all(),
    ).toEqual([
      {
        recipe_id: 'carrot-soup',
        duration_seconds: 4 * 60 * 60,
      },
      {
        recipe_id: 'luck-potion',
        duration_seconds: 5 * 60 * 60,
      },
    ]);
    expect(
      db.$client
        .query<{ spot_name: string; status: string }, []>(
          `SELECT spot_name, status FROM scouted_spots_history
          ORDER BY spot_name`,
        )
        .all(),
    ).toEqual([
      { spot_name: 'Active', status: 'active' },
      { spot_name: 'Expired closed', status: 'expired' },
      { spot_name: 'Expired open', status: 'expired' },
      { spot_name: 'Left', status: 'left' },
    ]);
    const active = db.$client
      .query<{ buffs: string }, []>(
        `SELECT buffs FROM scouted_spots_history WHERE spot_name = 'Active'`,
      )
      .get();
    expect(JSON.parse(active?.buffs ?? '[]')).toEqual([
      { type: 'money', value: 10 },
      { type: 'rareness', value: 5 },
    ]);
  });

  test('moves non-weather states into inventory', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name = '20260802140000_inventory'`);
    db.$client.run('DROP INDEX inventory_object_type_player_changed_at_idx');
    db.$client.run('DROP INDEX inventory_object_type_player_unique');
    db.$client.run('ALTER TABLE inventory RENAME TO states');
    db.$client.run(`INSERT INTO states
      (changed_at, valid_till, object_type, player, state) VALUES
      ('2026-08-02T10:00:00.000Z', NULL, 'weather', NULL, '{}'),
      ('2026-08-02T10:01:00.000Z', NULL, 'player-profile', 'fisher', '{}')`);

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'states')).toBe(false);
    expect(
      db.$client
        .query<{ object_type: string }, []>(
          'SELECT object_type FROM inventory ORDER BY object_type',
        )
        .all(),
    ).toEqual([{ object_type: 'player-profile' }]);
  });

  test('preserves JSON location history when its ledger entry is rebuilt', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`INSERT INTO scouted_spots_history
      (spot_name, buffs, started_at, status) VALUES
      ('Preserved', '[{"type":"money","value":5}]',
       '2026-08-18T10:00:00.000Z', 'ignored')`);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name = '20260818130000_location_history_json'`);

    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<{ buffs: string; status: string }, []>(
          `SELECT buffs, status FROM scouted_spots_history
          WHERE spot_name = 'Preserved'`,
        )
        .get(),
    ).toEqual({
      buffs: '[{"type":"money","value":5}]',
      status: 'ignored',
    });
  });

  test('rebuilds the location projection without snapshot rows', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`INSERT INTO scouted_spots_history
      (spot_name, buffs, started_at, status) VALUES
      ('Projected', '[{"type":"money","value":25}]',
       '2099-01-01T10:00:00.000Z', 'active')`);
    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('location', 'money', 'percent', 99)`);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name = '20260818200000_location_buffs_projection'`);

    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<{ count: number }, []>(`SELECT count(*) AS count
          FROM buffs_snapshot WHERE buff_source = 'location'`)
        .get()?.count,
    ).toBe(0);
    expect(hasView(db.$client, 'buffs_projection')).toBe(true);
    expect(
      db.$client
        .query<{ buff_value: number }, []>(`SELECT buff_value
          FROM buffs_projection
          WHERE buff_source = 'location' AND buff_type = 'money'`)
        .get()?.buff_value,
    ).toBe(25);
  });

  test('rebuilds the weather projection without snapshot rows', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`INSERT INTO weather_history (interval, details, is_blank)
      VALUES ('2099-01-01T10:00:00.000Z',
        '{"condition":"rain","buffs":{"rareness":25}}', 0)`);
    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('weather', 'rareness', 'percent', 99)`);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name = '20260818210000_weather_buffs_projection'`);

    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<{ count: number }, []>(`SELECT count(*) AS count
          FROM buffs_snapshot WHERE buff_source = 'weather'`)
        .get()?.count,
    ).toBe(0);
    expect(
      db.$client
        .query<{ buff_value: number; expires_at: string }, []>(`SELECT
          buff_value, expires_at FROM buffs_projection
          WHERE buff_source = 'weather' AND buff_type = 'rareness'`)
        .get(),
    ).toEqual({
      buff_value: 25,
      expires_at: '2099-01-01T11:00:00.000Z',
    });

    db.$client.run(`INSERT INTO weather_history (interval, details, is_blank)
      VALUES ('2099-01-01T11:00:00.000Z', 'not-json', 0)`);
    expect(() =>
      db?.$client.query('SELECT * FROM buffs_projection').all(),
    ).not.toThrow();
  });

  test('repairs outgoing commands created before bot outcome processing existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('DROP INDEX outgoing_commands_unprocessed_idx');
    db.$client.run(
      'ALTER TABLE outgoing_commands DROP COLUMN bot_processed_at',
    );

    expect(getColumnNames(db.$client, 'outgoing_commands')).not.toContain(
      'bot_processed_at',
    );

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'outgoing_commands')).toContain(
      'bot_processed_at',
    );
    expect(getIndexNames(db.$client, 'outgoing_commands')).toContain(
      'outgoing_commands_unprocessed_idx',
    );
  });

  test('polls unprocessed sent commands through an index', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);

    const plan = db.$client
      .query<{ detail: string }, [string, number]>(`
        EXPLAIN QUERY PLAN
        SELECT * FROM outgoing_commands
        WHERE status = ?1 AND bot_processed_at IS NULL
        ORDER BY sent_at, id
        LIMIT ?2
      `)
      .all('sent', 100)
      .map((row): string => row.detail);

    expect(plan).toEqual([
      'SEARCH outgoing_commands USING INDEX outgoing_commands_unprocessed_idx (bot_processed_at=? AND status=?)',
    ]);
  });

  test('adds the suspects list to an early profile_reconciliations', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('ALTER TABLE profile_reconciliations DROP COLUMN suspects');

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'profile_reconciliations')).toContain(
      'suspects',
    );
  });

  test('renames legacy player buff sources', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`DELETE FROM __drizzle_migrations
      WHERE name >= '20260718130000_rename_player_buff_sources'`);
    db.$client.run('DROP TABLE buffs_snapshot');
    db.$client.run(`
      CREATE TABLE current_buffs (
        id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        buff_source text NOT NULL,
        buff_type text NOT NULL,
        buff_value integer DEFAULT 0 NOT NULL
      )
    `);
    db.$client.run(`CREATE UNIQUE INDEX current_buffs_source_type_unique
      ON current_buffs (buff_source, buff_type)`);
    db.$client.run(`
      INSERT INTO current_buffs (buff_source, buff_type, buff_value) VALUES
        ('player-summary:consumable:rare-elixir:stack-1', 'money', 10),
        ('player-summary:rod', 'catch', 20),
        ('player-summary:prestige', 'xp', 30),
        ('player-summary:tool:gathering', 'gathering-yield', 40),
        ('player-summary:tool:mine', 'mining-yield', 50),
        ('player-summary:equipment:amulet', 'resource-speed', 60)
    `);

    runDatabaseMigrations(db);

    const rows = db.$client
      .query<
        {
          buff_source: string;
          buff_type: string;
          buff_operation: string;
        },
        []
      >(`
      SELECT buff_source, buff_type, buff_operation FROM buffs_snapshot
      WHERE buff_source <> 'location' AND buff_value >= 10
      ORDER BY buff_source, buff_type
    `)
      .all();
    expect(rows).toEqual([
      {
        buff_source: 'equipment:amulet',
        buff_type: 'gathering-yield',
        buff_operation: 'percent',
      },
      {
        buff_source: 'equipment:amulet',
        buff_type: 'mining-yield',
        buff_operation: 'percent',
      },
      {
        buff_source: 'equipment:rod',
        buff_type: 'chance-to-catch',
        buff_operation: 'percent',
      },
      {
        buff_source: 'profile:prestige',
        buff_type: 'xp',
        buff_operation: 'percent',
      },
      {
        buff_source: 'tool:gathering',
        buff_type: 'gathering-yield',
        buff_operation: 'percent',
      },
      {
        buff_source: 'tool:mine',
        buff_type: 'mining-yield',
        buff_operation: 'percent',
      },
    ]);
  });

  test('enforces current buff operation values and source-type identity', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);

    db.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('story', 'xp', 'multiply', 200)`);

    expect(() =>
      db?.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('story', 'xp', 'percent', 100)`),
    ).toThrow();
    expect(() =>
      db?.$client.run(`INSERT INTO buffs_snapshot
      (buff_source, buff_type, buff_operation, buff_value)
      VALUES ('story', 'money', 'invalid', 100)`),
    ).toThrow();
  });

  test('preserves current-schema app tables and removes old schema_migrations', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('DROP TABLE __drizzle_migrations');
    db.$client.run(`
      CREATE TABLE schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    runDatabaseMigrations(db);

    expect(hasTable(db.$client, 'chat_messages')).toBe(false);
    expect(hasTable(db.$client, '__drizzle_migrations')).toBe(true);
    expect(hasTable(db.$client, 'schema_migrations')).toBe(false);
  });

  test('repairs goods table created before price and internal_name existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE goods (
        id integer PRIMARY KEY AUTOINCREMENT,
        name text NOT NULL,
        quantity integer DEFAULT 0 NOT NULL,
        owned_by text NOT NULL,
        observed_at text NOT NULL
      )
    `);
    db.$client.run(`
      INSERT INTO goods (name, quantity, owned_by, observed_at)
      VALUES ('Гриб', 3, 'bot', '2026-07-08T10:00:00.000Z')
    `);

    runDatabaseMigrations(db);

    const columns = getColumnNames(db.$client, 'goods');

    expect(columns).toContain('price');
    expect(columns).toContain('internal_name');
    expect(columns).not.toContain('name');
    expect(
      db.$client
        .query<{ internal_name: string }, []>(`
          SELECT internal_name
          FROM goods
        `)
        .get(),
    ).toEqual({ internal_name: 'mushroom' });
  });

  test('seeds goods catalog and reviewed candidate rows', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));

    runDatabaseMigrations(db);

    const rows = db.$client
      .query<
        {
          internal_name: string;
          icon: string | null;
          external_name: string;
          note: string | null;
        },
        []
      >(`
        SELECT internal_name, icon, external_name, note
        FROM goods_catalog
        WHERE internal_name IN ('sea_salt', 'manor_flint')
        ORDER BY internal_name
      `)
      .all();
    const rowCount = db.$client
      .query<{ count: number }, []>(`
        SELECT COUNT(*) AS count
        FROM goods_catalog
      `)
      .get();
    const candidateRowCount = db.$client
      .query<{ count: number }, []>(`
        SELECT COUNT(*) AS count
        FROM goods_catalog_candidates
      `)
      .get();
    const candidate = db.$client
      .query<
        {
          candidate_key: string;
          icon: string;
          raw_segment: string;
          seen_count: number;
        },
        []
      >(`
        SELECT candidate_key, icon, raw_segment, seen_count
        FROM goods_catalog_candidates
        WHERE candidate_key = 'inventory|🪨|'
      `)
      .get();

    expect(rowCount?.count).toBe(55);
    expect(candidateRowCount?.count).toBe(14);
    expect(candidate).toEqual({
      candidate_key: 'inventory|🪨|',
      icon: '🪨',
      raw_segment: '🪨3',
      seen_count: 2,
    });
    expect(rows).toEqual([
      {
        internal_name: 'manor_flint',
        icon: null,
        external_name: 'кремінь',
        note: 'дивний кремінь №2 з шахти',
      },
      {
        internal_name: 'sea_salt',
        icon: '🧂',
        external_name: 'Морська сіль',
        note: null,
      },
    ]);
  });

  test('repairs goods catalog tables created before id and first_seen_in existed', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE goods_catalog (
        internal_name text PRIMARY KEY NOT NULL,
        icon text,
        external_name text,
        created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL,
        updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);
    db.$client.run(`
      INSERT INTO goods_catalog (internal_name, icon, external_name)
      VALUES ('mushroom', '🍄', 'Гриб')
    `);
    db.$client.run(`
      CREATE TABLE goods_catalog_candidates (
        id integer PRIMARY KEY AUTOINCREMENT,
        candidate_key text NOT NULL,
        icon text,
        external_name text,
        raw_segment text NOT NULL,
        message_type text NOT NULL,
        first_seen_at text NOT NULL,
        last_seen_at text NOT NULL,
        seen_count integer DEFAULT 1 NOT NULL
      )
    `);

    runDatabaseMigrations(db);

    expect(getColumnNames(db.$client, 'goods_catalog')[0]).toBe('id');
    expect(getColumnNames(db.$client, 'goods_catalog')).toContain('note');
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'first_seen_in',
    );
    expect(getColumnNames(db.$client, 'goods_catalog_candidates')).toContain(
      'note',
    );
    expect(
      db.$client
        .query<
          { internal_name: string; icon: string; external_name: string },
          []
        >(`
          SELECT internal_name, icon, external_name
          FROM goods_catalog
        `)
        .get(),
    ).toEqual({
      internal_name: 'mushroom',
      icon: '🍄',
      external_name: 'Гриб',
    });
  });

  test('cancels unsent legacy commands and deletes legacy states', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`
      INSERT INTO outgoing_commands (channel, message, lane, origin_occurrence_id)
      VALUES
        ('#channel', 'manual', 'urgent', NULL),
        ('#channel', 'full boat', 'urgent', 'full-boat-return:1'),
        ('#channel', 'weather', 'timed', 'occ:hourly-weather:1'),
        ('#channel', 'drill', 'urgent', 'execution:abc'),
        ('#channel', 'filler', 'urgent', 'filler:execution:abc'),
        ('#channel', 'answer', 'emergency', NULL)
    `);
    db.$client.run(`
      INSERT INTO inventory (changed_at, object_type, player, state) VALUES
        ('2026-10-22T10:00:00.000Z', 'player-water-position', '@gazdazubb', '{}'),
        ('2026-10-22T10:00:00.000Z', 'command-response:scout', '@gazdazubb', '{}'),
        ('2026-10-22T10:00:00.000Z', 'player-buffs', '@gazdazubb', '{}')
    `);
    db.$client.run(`
      DELETE FROM __drizzle_migrations
      WHERE name = '20261022120000_retire_legacy_automation'
    `);

    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<{ message: string; status: string }, []>(
          'SELECT message, status FROM outgoing_commands ORDER BY id',
        )
        .all(),
    ).toEqual([
      { message: 'manual', status: 'cancelled' },
      { message: 'full boat', status: 'cancelled' },
      { message: 'weather', status: 'cancelled' },
      { message: 'drill', status: 'pending' },
      { message: 'filler', status: 'pending' },
      { message: 'answer', status: 'pending' },
    ]);
    expect(
      db.$client
        .query<{ object_type: string }, []>(
          'SELECT object_type FROM inventory ORDER BY object_type',
        )
        .all(),
    ).toEqual([{ object_type: 'player-buffs' }]);
  });

  test('reads a player observation type through its own index', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);

    const plan = db.$client
      .query<{ detail: string }, [string, string, string]>(`
        EXPLAIN QUERY PLAN
        SELECT * FROM observations
        WHERE kind = ?1 AND player_id = ?2 AND type IN (?3)
        ORDER BY occurred_at DESC, recorded_at DESC
        LIMIT 1
      `)
      .all('game', '@player', 'profile')
      .map((row): string => row.detail);

    expect(plan).toEqual([
      'SEARCH observations USING INDEX observations_player_kind_type_occurred_idx (player_id=? AND kind=? AND type=?)',
    ]);
    expect(hasTable(db.$client, 'sqlite_stat1')).toBe(true);
  });

  test('moves players keyed by Twitch user ID to @login IDs', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('DROP INDEX players_twitch_user_id_unique');
    db.$client.run('DROP INDEX players_main_unique');
    for (const column of ['twitch_user_id', 'is_main', 'enabled']) {
      db.$client.run(`ALTER TABLE players DROP COLUMN ${column}`);
    }
    db.$client.run(`
      INSERT INTO players (id, twitch_login) VALUES ('1392174604', 'gazdazubb')
    `);
    db.$client.run(`
      INSERT INTO player_settings (player_id) VALUES ('1392174604')
    `);
    db.$client.run(`
      INSERT INTO outgoing_commands (channel, message, player_id)
      VALUES ('#channel', 'інв', '1392174604'), ('#channel', 'answer', NULL)
    `);

    runDatabaseMigrations(db);
    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<Record<string, unknown>, []>(`
          SELECT id, twitch_login, twitch_user_id, is_main, enabled FROM players
        `)
        .all(),
    ).toEqual([
      {
        id: '@gazdazubb',
        twitch_login: 'gazdazubb',
        twitch_user_id: '1392174604',
        is_main: 1,
        enabled: 1,
      },
    ]);
    expect(
      db.$client
        .query<{ player_id: string }, []>(
          'SELECT player_id FROM player_settings',
        )
        .all(),
    ).toEqual([{ player_id: '@gazdazubb' }]);
    expect(
      db.$client
        .query<{ player_id: string | null }, []>(
          'SELECT player_id FROM outgoing_commands ORDER BY id',
        )
        .all(),
    ).toEqual([{ player_id: '@gazdazubb' }, { player_id: null }]);
  });

  test('splits fish kinds out of catches and names the estimate filler generic', (): void => {
    const cutoff = '2026-11-01T15:14:47.799Z';
    const estimate = `estimate, cutoff ${cutoff} (досягнення 🎣Титан(15k🐟))`;

    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run('DROP TABLE fish_catches');
    db.$client.run('DROP TABLE fish_kinds');
    db.$client.run(`
      CREATE TABLE fish_catches (
        player_id text NOT NULL,
        fish_name text NOT NULL,
        emoji text,
        aquarium_group text,
        rarity text,
        count integer DEFAULT 0 NOT NULL,
        max_fur integer,
        max_xp integer,
        notes text,
        last_message_id text,
        created_at text NOT NULL,
        updated_at text NOT NULL,
        PRIMARY KEY (player_id, fish_name)
      )
    `);
    db.$client
      .query(`
        INSERT INTO fish_catches (
          player_id, fish_name, emoji, aquarium_group, rarity, count,
          max_fur, max_xp, notes, last_message_id, created_at, updated_at
        ) VALUES
          ('@gazdazubb', 'Бичок', '🐟', 'standard', NULL, 14931,
            NULL, NULL, ?1, NULL, ?2, ?2),
          ('@gazdazubb', 'Вугор', '🐍', 'standard', 'regular', 40,
            428, 46, ?1, 'm-1', ?2, '2026-11-06T10:00:00.000Z'),
          ('@thirdfile', 'Вугор', '🐍', NULL, NULL, 16,
            NULL, NULL, ?1, NULL, '2026-11-01T15:40:03.719Z',
            '2026-11-01T15:40:03.719Z'),
          ('@dusk_rue', 'Бичок', '🐟', NULL, 'regular', 3,
            73, 17, NULL, 'm-2', '2026-11-01T17:23:06.418Z',
            '2026-11-01T17:30:00.000Z'),
          ('@dusk_rue', 'Сом', '🐟', 'standard', 'regular', 12,
            225, 34, NULL, 'm-3', '2026-11-01T17:23:06.418Z',
            '2026-11-01T17:40:00.000Z')
      `)
      .run(estimate, cutoff);
    db.$client.run(`
      DELETE FROM __drizzle_migrations WHERE name = '20261106120000_fish_kinds'
    `);

    runDatabaseMigrations(db);

    expect(getPrimaryKeyColumns(db.$client, 'fish_catches')).toEqual([
      'player_id',
      'fish_id',
    ]);
    expect(
      db.$client
        .query<Record<string, unknown>, []>(`
          SELECT id, name, emoji, aquarium_group, rarity, created_at
          FROM fish_kinds ORDER BY id
        `)
        .all(),
    ).toEqual([
      {
        id: 1,
        name: 'generic_fish',
        emoji: null,
        aquarium_group: null,
        rarity: null,
        created_at: cutoff,
      },
      {
        id: 2,
        name: 'Бичок',
        emoji: '🐟',
        aquarium_group: 'standard',
        rarity: 'regular',
        created_at: cutoff,
      },
      {
        id: 3,
        name: 'Вугор',
        emoji: '🐍',
        aquarium_group: 'standard',
        rarity: 'regular',
        created_at: cutoff,
      },
      {
        id: 4,
        name: 'Сом',
        emoji: '🐟',
        aquarium_group: 'standard',
        rarity: 'regular',
        created_at: '2026-11-01T17:23:06.418Z',
      },
    ]);
    expect(
      db.$client
        .query<Record<string, unknown>, []>(`
          SELECT player_id, fish_id, count, max_fur, notes IS NOT NULL AS estimated
          FROM fish_catches ORDER BY player_id, fish_id
        `)
        .all(),
    ).toEqual([
      {
        player_id: '@dusk_rue',
        fish_id: 2,
        count: 3,
        max_fur: 73,
        estimated: 0,
      },
      {
        player_id: '@dusk_rue',
        fish_id: 4,
        count: 12,
        max_fur: 225,
        estimated: 0,
      },
      {
        player_id: '@gazdazubb',
        fish_id: 1,
        count: 14930,
        max_fur: null,
        estimated: 1,
      },
      {
        player_id: '@gazdazubb',
        fish_id: 2,
        count: 1,
        max_fur: null,
        estimated: 1,
      },
      {
        player_id: '@gazdazubb',
        fish_id: 3,
        count: 40,
        max_fur: 428,
        estimated: 1,
      },
      {
        player_id: '@thirdfile',
        fish_id: 3,
        count: 16,
        max_fur: null,
        estimated: 1,
      },
    ]);
  });

  test('moves trash seen before the cutoff out of generic_fish', (): void => {
    const cutoff = '2026-11-06T21:00:00.000Z';

    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`
      INSERT INTO players (id, twitch_login, twitch_user_id) VALUES
        ('@gazdazubb', 'gazdazubb', '1'), ('@dusk_rue', 'dusk_rue', '2')
    `);
    db.$client
      .query(`
        INSERT INTO fish_catches (player_id, fish_id, count, notes, created_at, updated_at)
        VALUES
          ('@gazdazubb', 1, 100, ?1, ?2, ?2),
          ('@dusk_rue', 1, 3, ?1, ?2, ?2)
      `)
      .run(`estimate, cutoff ${cutoff} (улов: всього спіймано 92)`, cutoff);
    db.$client.run(`
      INSERT INTO observations
        (message_id, player_id, kind, type, text, occurred_at, recorded_at)
      VALUES
        ${trashObservation('t-1', '@gazdazubb', '2026-10-31T10:00:00.000Z')},
        ${trashObservation('t-2', '@gazdazubb', '2026-11-06T20:59:59.999Z')},
        ${trashObservation('t-3', '@gazdazubb', '2026-11-06T21:05:00.000Z')},
        ${trashObservation('t-4', '@dusk_rue', '2026-11-02T10:00:00.000Z')},
        ${trashObservation('t-5', '@dusk_rue', '2026-11-03T10:00:00.000Z')},
        ${trashObservation('t-6', '@dusk_rue', '2026-11-04T10:00:00.000Z')},
        ${trashObservation('t-7', '@somebody_else', '2026-11-04T10:00:00.000Z')}
    `);

    runDatabaseMigrations(db);
    runDatabaseMigrations(db);

    expect(
      db.$client
        .query<Record<string, unknown>, []>(`
          SELECT player_id, name, count, last_message_id
          FROM fish_catches JOIN fish_kinds ON fish_kinds.id = fish_id
          ORDER BY player_id, fish_id
        `)
        .all(),
    ).toEqual([
      {
        player_id: '@dusk_rue',
        name: 'generic_fish',
        count: 0,
        last_message_id: null,
      },
      {
        player_id: '@dusk_rue',
        name: 'trash',
        count: 3,
        last_message_id: 't-6',
      },
      {
        player_id: '@gazdazubb',
        name: 'generic_fish',
        count: 98,
        last_message_id: null,
      },
      {
        player_id: '@gazdazubb',
        name: 'trash',
        count: 3,
        last_message_id: 't-3',
      },
    ]);
  });

  test('rejects an older partial custom schema', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    db.$client.run(`
      CREATE TABLE states (
        changed_at TEXT NOT NULL,
        valid_till TEXT NOT NULL,
        object_type TEXT NOT NULL,
        state TEXT NOT NULL
      )
    `);

    expect((): void => runDatabaseMigrations(db!)).toThrow(
      /SQLite schema is older than the Drizzle baseline/,
    );
  });
});

describe('goods catalog categories', (): void => {
  type CatalogRow = {
    internal_name: string;
    icon: string | null;
    external_name: string | null;
    note: string | null;
    category: string | null;
    ep_level: number | null;
  };

  let db: AppDatabase | null = null;

  const catalog = (database: AppDatabase): CatalogRow[] =>
    database.$client
      .query<CatalogRow, []>(
        `SELECT internal_name, icon, external_name, note, category, ep_level
        FROM goods_catalog ORDER BY internal_name`,
      )
      .all();

  afterEach((): void => {
    if (db) {
      closeDatabase(db);
      db = null;
    }
  });

  test('gives every catalogued good a category', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);

    const rows = catalog(db);

    expect(rows.filter((row): boolean => row.category === null)).toEqual([]);
    expect(
      rows
        .filter((row): boolean => row.ep_level !== null)
        .map((row): [string, string | null, number | null] => [
          row.internal_name,
          row.category,
          row.ep_level,
        ]),
    ).toEqual([
      ['coral_berry', 'extended-prestige', 1],
      ['exotic_moss', 'extended-prestige', 1],
      ['palm_oil', 'extended-prestige', 1],
      ['tropical_salt', 'extended-prestige', 1],
    ]);
    expect(
      rows.find((row): boolean => row.internal_name === 'titan_shard')
        ?.category,
    ).toBe('extra-rare');
  });

  test('rewrites regular goods in place and leaves everything else', (): void => {
    db = createDrizzleDatabase(new Database(':memory:'));
    runDatabaseMigrations(db);
    db.$client.run(`UPDATE goods_catalog
      SET icon = '❓', external_name = 'old', category = 'meadow',
        note = 'kept by hand'
      WHERE internal_name = 'flint'`);
    db.$client.run(`UPDATE goods_catalog SET icon = '❓'
      WHERE internal_name = 'coral_berry'`);
    db.$client
      .run(`INSERT INTO goods_catalog (internal_name, icon, external_name)
      VALUES ('odd_find', '❔', 'Дивна знахідка')`);
    const before = catalog(db);

    runDatabaseMigrations(db);
    const after = catalog(db);

    expect(after).toHaveLength(before.length);
    expect(after.find((row): boolean => row.internal_name === 'flint')).toEqual(
      {
        internal_name: 'flint',
        icon: '🔥',
        external_name: 'Кремінь',
        note: 'kept by hand',
        category: 'mine',
        ep_level: null,
      },
    );
    // Extended prestige goods and goods outside the list stay as they are.
    for (const name of ['coral_berry', 'odd_find']) {
      expect(after.find((row): boolean => row.internal_name === name)).toEqual(
        before.find((row): boolean => row.internal_name === name),
      );
    }
  });
});
