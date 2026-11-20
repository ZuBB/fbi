import type { Database } from 'bun:sqlite';
import path from 'node:path';

import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';

import { TWO_DAY_EVENT_BUFF_SOURCE } from '../../shared/protocol/current-buffs.js';
import {
  BUFFS_PROJECTION_VIEW_SQL,
  SHARED_BUFFS_PLAYER,
} from './buffs-projection-view.js';
import type { AppDatabase } from './client.js';
import { syncCatalogGoods } from './sync-catalog-goods.js';

const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
const SPOT_HISTORY_MIGRATION = '20260802120000_consumable_and_spot_history';
const BUFFS_SNAPSHOT_MIGRATION = '20260802130000_buffs_snapshot';
const INVENTORY_MIGRATION = '20260802140000_inventory';
const HISTORY_LIFECYCLE_MIGRATION = '20260818120000_history_lifecycle_statuses';
const LOCATION_HISTORY_JSON_MIGRATION = '20260818130000_location_history_json';
const CONSUMABLE_BUFFS_PROJECTION_MIGRATION =
  '20260818190000_consumable_buffs_projection';

const currentSchema = {
  auth_credentials: [
    'id',
    'provider',
    'purpose',
    'username',
    'user_id',
    'access_token',
    'refresh_token',
    'expires_at',
    'scopes',
    'created_at',
    'updated_at',
  ],
  fishing_police_questions: [
    'id',
    'message_id',
    'addressee',
    'question',
    'status',
    'puzzle_type',
    'answers',
    'asked_at',
    'deadline_at',
    'closed_at',
  ],
  inventory: ['changed_at', 'valid_till', 'object_type', 'player', 'state'],
} as const;

const currentIndexes = [
  'auth_credentials_provider_user_purpose_unique',
  'fishing_police_questions_message_id_unique',
  'fishing_police_questions_status_addressee_deadline_idx',
  'inventory_object_type_player_changed_at_idx',
  'inventory_object_type_player_unique',
] as const;

type TableName = keyof typeof currentSchema;

type SqliteMasterRow = {
  name: string;
};

type TableColumnRow = {
  name: string;
};

const tableNames = Object.keys(currentSchema) as TableName[];

const getExistingAppTables = (sqlite: Database): string[] => {
  const tablePlaceholders = tableNames.map((): string => '?').join(', ');

  return sqlite
    .query<SqliteMasterRow, string[]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name IN (${tablePlaceholders})
    `)
    .all(...tableNames)
    .map((row): string => row.name);
};

const getColumns = (sqlite: Database, tableName: TableName): string[] => {
  return sqlite
    .query<TableColumnRow, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row): string => row.name);
};

const getTableColumns = (sqlite: Database, tableName: string): string[] => {
  return sqlite
    .query<TableColumnRow, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row): string => row.name);
};

const getIndexes = (sqlite: Database): string[] => {
  return sqlite
    .query<SqliteMasterRow, []>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'index'
    `)
    .all()
    .map((row): string => row.name);
};

const hasTable = (sqlite: Database, tableName: string): boolean => {
  return (
    sqlite
      .query<SqliteMasterRow, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?1
    `)
      .get(tableName) !== null
  );
};

const isNamedMigrationApplied = (
  sqlite: Database,
  migrationName: string,
): boolean =>
  hasTable(sqlite, '__drizzle_migrations') &&
  getTableColumns(sqlite, '__drizzle_migrations').includes('name') &&
  sqlite
    .query<{ found: number }, [string]>(
      'SELECT 1 AS found FROM __drizzle_migrations WHERE name = ?1',
    )
    .get(migrationName) !== null;

const ensureLegacyBuffHistoryTable = (sqlite: Database): void => {
  const migrationApplied = isNamedMigrationApplied(
    sqlite,
    SPOT_HISTORY_MIGRATION,
  );
  if (
    !migrationApplied &&
    hasTable(sqlite, 'scouted_spots_history') &&
    !hasTable(sqlite, 'buff_history')
  ) {
    sqlite.run(`CREATE TABLE buff_history (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      spot_name text NOT NULL,
      buff_type text NOT NULL,
      buff_value integer NOT NULL,
      arrived_at text NOT NULL,
      ended_at text
    )`);
  }
};

const getUnappliedHistoryMigration = (
  sqlite: Database,
  hasConsumableExpiry: boolean,
): string | null => {
  if (!isNamedMigrationApplied(sqlite, HISTORY_LIFECYCLE_MIGRATION))
    return HISTORY_LIFECYCLE_MIGRATION;
  if (!isNamedMigrationApplied(sqlite, LOCATION_HISTORY_JSON_MIGRATION))
    return LOCATION_HISTORY_JSON_MIGRATION;
  if (
    hasConsumableExpiry &&
    !isNamedMigrationApplied(sqlite, CONSUMABLE_BUFFS_PROJECTION_MIGRATION)
  )
    return CONSUMABLE_BUFFS_PROJECTION_MIGRATION;
  return null;
};

const prepareHistoryTablesForLedgerReplay = (sqlite: Database): boolean => {
  if (
    !hasTable(sqlite, 'scouted_spots_history') ||
    !hasTable(sqlite, 'cooked_consumables_history')
  )
    return false;
  const spotColumns = new Set(getTableColumns(sqlite, 'scouted_spots_history'));
  const consumableColumns = new Set(
    getTableColumns(sqlite, 'cooked_consumables_history'),
  );
  if (
    !spotColumns.has('status') ||
    (!consumableColumns.has('status') && !consumableColumns.has('expires_at'))
  )
    return false;
  const currentHistoryMigration = getUnappliedHistoryMigration(
    sqlite,
    consumableColumns.has('expires_at'),
  );
  if (!currentHistoryMigration) return false;

  const spotHistoryApplied = isNamedMigrationApplied(
    sqlite,
    SPOT_HISTORY_MIGRATION,
  );
  const lifecycleApplied = isNamedMigrationApplied(
    sqlite,
    HISTORY_LIFECYCLE_MIGRATION,
  );

  sqlite.run(
    'DROP INDEX IF EXISTS scouted_spots_history_status_started_at_idx',
  );
  sqlite.run(
    'DROP INDEX IF EXISTS cooked_consumables_history_status_started_at_idx',
  );
  sqlite.run('DROP INDEX IF EXISTS cooked_consumables_history_expires_at_idx');
  sqlite.run('DROP INDEX IF EXISTS cooked_consumables_history_recipe_id_idx');
  sqlite.run(
    'DROP INDEX IF EXISTS cooked_consumables_history_application_effect_unique',
  );
  sqlite.run('DROP VIEW IF EXISTS buffs_projection');
  sqlite.run(`ALTER TABLE scouted_spots_history
    RENAME TO scouted_spots_history_lifecycle_backup`);
  sqlite.run(`ALTER TABLE cooked_consumables_history
    RENAME TO cooked_consumables_history_lifecycle_backup`);
  if (spotHistoryApplied) {
    sqlite.run(`CREATE TABLE scouted_spots_history (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      spot_name text NOT NULL,
      buff_type text NOT NULL,
      buff_value integer NOT NULL,
      started_at text NOT NULL,
      status text DEFAULT 'scouted' NOT NULL
    )`);
    if (!lifecycleApplied)
      sqlite.run(`CREATE TABLE cooked_consumables_history (
        id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        consumable_kind text NOT NULL,
        recipe_id text NOT NULL,
        buff_type text NOT NULL,
        buff_value integer NOT NULL,
        stack_index integer DEFAULT 1 NOT NULL,
        applied_at text NOT NULL,
        expires_at text NOT NULL
      )`);
  } else {
    sqlite.run(`CREATE TABLE IF NOT EXISTS buff_history (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      spot_name text NOT NULL,
      buff_type text NOT NULL,
      buff_value integer NOT NULL,
      arrived_at text NOT NULL,
      ended_at text
    )`);
  }
  return true;
};

const restoreHistoryTablesAfterLedgerReplay = (sqlite: Database): void => {
  sqlite.run('DROP VIEW IF EXISTS buffs_projection');
  sqlite.run('DROP TABLE IF EXISTS scouted_spots_history');
  sqlite.run('DROP TABLE IF EXISTS cooked_consumables_history');
  sqlite.run(`ALTER TABLE scouted_spots_history_lifecycle_backup
    RENAME TO scouted_spots_history`);
  sqlite.run(`ALTER TABLE cooked_consumables_history_lifecycle_backup
    RENAME TO cooked_consumables_history`);
  sqlite.run(`CREATE INDEX scouted_spots_history_status_started_at_idx
    ON scouted_spots_history (status, started_at)`);
  const consumableColumns = new Set(
    getTableColumns(sqlite, 'cooked_consumables_history'),
  );
  if (consumableColumns.has('expires_at'))
    sqlite.run(`CREATE INDEX cooked_consumables_history_expires_at_idx
      ON cooked_consumables_history (expires_at)`);
  else
    sqlite.run(`CREATE INDEX cooked_consumables_history_status_started_at_idx
      ON cooked_consumables_history (status, started_at)`);
  sqlite.run(`CREATE INDEX cooked_consumables_history_recipe_id_idx
    ON cooked_consumables_history (recipe_id)`);
  sqlite.run(`CREATE UNIQUE INDEX
    cooked_consumables_history_application_effect_unique
    ON cooked_consumables_history
      (recipe_id, buff_type, stack_index, started_at)`);
  if (consumableColumns.has('expires_at'))
    sqlite.run(`CREATE VIEW buffs_projection AS
      WITH latest_location AS (
        SELECT buffs, started_at, status
        FROM scouted_spots_history
        WHERE status IN ('active', 'expired', 'left')
        ORDER BY started_at DESC, id DESC
        LIMIT 1
      ),
      latest_weather AS (
        SELECT interval, details
        FROM weather_history
        ORDER BY interval DESC
        LIMIT 1
      )
      SELECT buff_source, buff_type, buff_operation, buff_value,
        NULL AS expires_at FROM buffs_snapshot
      WHERE buff_source NOT IN ('location', 'weather')
      UNION ALL
      SELECT
        'recipes:' || consumable_kind || ':' || recipe_id ||
          ':application-' || id || ':stack-' || stack_index AS buff_source,
        buff_type, 'percent' AS buff_operation, buff_value, expires_at
      FROM cooked_consumables_history
      UNION ALL
      SELECT 'location' AS buff_source,
        json_extract(location_buff.value, '$.type') AS buff_type,
        'percent' AS buff_operation,
        CAST(json_extract(location_buff.value, '$.value') AS INTEGER)
          AS buff_value,
        strftime('%Y-%m-%dT%H:%M:%fZ', started_at, '+2 hours')
          AS expires_at
      FROM latest_location, json_each(latest_location.buffs) AS location_buff
      WHERE latest_location.status = 'active'
        AND json_extract(location_buff.value, '$.type')
          IN ('rareness', 'cooldown', 'money')
        AND json_type(location_buff.value, '$.value')
          IN ('integer', 'real')
      UNION ALL
      SELECT 'weather' AS buff_source,
        weather_buff.key AS buff_type,
        'percent' AS buff_operation,
        CAST(weather_buff.value AS INTEGER) AS buff_value,
        strftime('%Y-%m-%dT%H:%M:%fZ', latest_weather.interval, '+1 hour')
          AS expires_at
      FROM latest_weather,
        json_each(
          CASE WHEN json_valid(latest_weather.details)
            THEN latest_weather.details ELSE '{}' END,
          '$.buffs'
        ) AS weather_buff
      WHERE weather_buff.key IN ('chance-to-catch', 'rareness', 'curse')
        AND weather_buff.type IN ('integer', 'real')`);
};

const ensureLegacyCurrentBuffsTable = (sqlite: Database): void => {
  if (
    !isNamedMigrationApplied(sqlite, BUFFS_SNAPSHOT_MIGRATION) &&
    hasTable(sqlite, 'buffs_snapshot') &&
    !hasTable(sqlite, 'current_buffs')
  ) {
    sqlite.run(`CREATE TABLE current_buffs (
      buff_source text NOT NULL,
      buff_type text NOT NULL,
      buff_operation text DEFAULT 'percent' NOT NULL,
      buff_value integer DEFAULT 0 NOT NULL,
      PRIMARY KEY (buff_source, buff_type),
      CHECK (buff_operation IN ('percent', 'multiply'))
    )`);
  }
};

const createInventoryTable = (sqlite: Database): void => {
  sqlite.run(`CREATE TABLE IF NOT EXISTS inventory (
    changed_at text NOT NULL,
    valid_till text,
    object_type text NOT NULL,
    player text,
    state text NOT NULL
  )`);
  sqlite.run(`CREATE INDEX IF NOT EXISTS inventory_object_type_player_changed_at_idx
    ON inventory (object_type, player, changed_at)`);
  sqlite.run(`CREATE UNIQUE INDEX IF NOT EXISTS inventory_object_type_player_unique
    ON inventory (object_type, player) WHERE player IS NOT NULL`);
};

const ensureInventoryMigrationTables = (sqlite: Database): void => {
  if (isNamedMigrationApplied(sqlite, INVENTORY_MIGRATION)) return;
  if (hasTable(sqlite, 'states')) {
    const columns = new Set(getTableColumns(sqlite, 'states'));
    const required = [
      'changed_at',
      'valid_till',
      'object_type',
      'player',
      'state',
    ];
    if (required.some((column): boolean => !columns.has(column)))
      throw new Error('SQLite schema is older than the Drizzle baseline.');
    createInventoryTable(sqlite);
  } else if (hasTable(sqlite, 'inventory')) {
    sqlite.run(`CREATE TABLE states (
      changed_at text NOT NULL,
      valid_till text,
      object_type text NOT NULL,
      player text,
      state text NOT NULL
    )`);
  }
};

const addGoodsPriceColumnIfMissing = (sqlite: Database): void => {
  if (!hasTable(sqlite, 'goods')) {
    return;
  }

  const columns = new Set(getTableColumns(sqlite, 'goods'));

  if (!columns.has('price')) {
    sqlite.run('ALTER TABLE goods ADD price integer');
  }
};

// profile_reconciliations first shipped without the suspects list; a DB that
// ran that version of its migration gets the column here.
const addProfileReconciliationSuspectsIfMissing = (sqlite: Database): void => {
  if (
    hasTable(sqlite, 'profile_reconciliations') &&
    !getTableColumns(sqlite, 'profile_reconciliations').includes('suspects')
  ) {
    sqlite.run(
      "ALTER TABLE profile_reconciliations ADD suspects text DEFAULT '[]' NOT NULL",
    );
  }
};

const knownGoodsInternalNameMappings = [
  ['Ягоди', 'berries'],
  ['Морква', 'carrot'],
  ['Насіння моркви', 'carrot_seed'],
  ['Ромашка', 'chamomile'],
  ['Коралова ягода', 'coral_berry'],
  ['Екзотичний мох', 'exotic_moss'],
  ['Кремінь', 'flint'],
  ['Часник', 'garlic'],
  ['Насіння часнику', 'garlic_seed'],
  ['Лаванда', 'lavender'],
  ['Лотос', 'lotus'],
  ['Гриб', 'mushroom'],
  ['Цибуля', 'onion'],
  ['Насіння цибулі', 'onion_seed'],
  ['Пальмова олія', 'palm_oil'],
  ['Перець', 'pepper'],
  ['Насіння перцю', 'pepper_seed'],
  ['Картопля', 'potato'],
  ['Насіння картоплі', 'potato_seed'],
  ['Гарбуз', 'pumpkin'],
  ['Насіння гарбуза', 'pumpkin_seed'],
  ['Морська сіль', 'sea_salt'],
  ['Помідор', 'tomato'],
  ['Тропічна сіль', 'tropical_salt'],
  ["Черв'як", 'worm'],
  ['Полин', 'wormwood'],
] as const;

const normalizeKnownGoodsInternalNames = (sqlite: Database): void => {
  for (const [externalName, internalName] of knownGoodsInternalNameMappings) {
    sqlite
      .query<[], [string, string]>(`
        UPDATE goods
        SET internal_name = ?2
        WHERE internal_name = ?1
          AND NOT EXISTS (
            SELECT 1
            FROM goods existing
            WHERE existing.owned_by = goods.owned_by
              AND existing.internal_name = ?2
          )
      `)
      .run(externalName, internalName);
  }
};

const repairGoodsIdentityColumn = (sqlite: Database): void => {
  if (!hasTable(sqlite, 'goods')) {
    return;
  }

  const columns = new Set(getTableColumns(sqlite, 'goods'));

  sqlite.run('DROP INDEX IF EXISTS goods_owned_by_name_unique');

  if (columns.has('name') && !columns.has('internal_name')) {
    sqlite.run('ALTER TABLE goods RENAME COLUMN name TO internal_name');
  }

  if (columns.has('internal_name') || columns.has('name')) {
    normalizeKnownGoodsInternalNames(sqlite);
    sqlite.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS goods_owned_by_internal_name_unique
      ON goods (owned_by, internal_name)
    `);
  }
};

const repairGoodsCatalogTables = (sqlite: Database): void => {
  if (hasTable(sqlite, 'goods_catalog')) {
    const columns = new Set(getTableColumns(sqlite, 'goods_catalog'));

    if (!columns.has('id')) {
      sqlite.run('DROP INDEX IF EXISTS goods_catalog_internal_name_unique');
      sqlite.run('DROP INDEX IF EXISTS goods_catalog_icon_idx');
      sqlite.run('DROP INDEX IF EXISTS goods_catalog_external_name_idx');
      sqlite.run('DROP INDEX IF EXISTS goods_catalog_icon_external_name_idx');
      sqlite.run('ALTER TABLE goods_catalog RENAME TO goods_catalog_old');
      sqlite.run(`
        CREATE TABLE goods_catalog (
          id integer PRIMARY KEY AUTOINCREMENT,
          internal_name text NOT NULL,
          icon text,
          external_name text,
          note text,
          created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL,
          updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL
        )
      `);
      const oldColumns = new Set(getTableColumns(sqlite, 'goods_catalog_old'));
      const noteSelect = oldColumns.has('note') ? 'note' : 'NULL';

      sqlite.run(`
        INSERT INTO goods_catalog (
          internal_name,
          icon,
          external_name,
          note,
          created_at,
          updated_at
        )
        SELECT
          internal_name,
          icon,
          external_name,
          ${noteSelect},
          created_at,
          updated_at
        FROM goods_catalog_old
        ORDER BY internal_name
      `);
      sqlite.run('DROP TABLE goods_catalog_old');
    }

    const catalogColumns = new Set(getTableColumns(sqlite, 'goods_catalog'));

    if (!catalogColumns.has('note')) {
      sqlite.run('ALTER TABLE goods_catalog ADD note text');
    }

    if (!catalogColumns.has('category')) {
      sqlite.run('ALTER TABLE goods_catalog ADD category text');
    }

    if (!catalogColumns.has('ep_level')) {
      sqlite.run('ALTER TABLE goods_catalog ADD ep_level integer');
    }

    sqlite.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS goods_catalog_internal_name_unique
      ON goods_catalog (internal_name)
    `);
    sqlite.run(`
      CREATE INDEX IF NOT EXISTS goods_catalog_icon_idx
      ON goods_catalog (icon)
    `);
    sqlite.run(`
      CREATE INDEX IF NOT EXISTS goods_catalog_external_name_idx
      ON goods_catalog (external_name)
    `);
    sqlite.run(`
      CREATE INDEX IF NOT EXISTS goods_catalog_icon_external_name_idx
      ON goods_catalog (icon, external_name)
    `);
  }

  if (hasTable(sqlite, 'goods_catalog_candidates')) {
    const columns = new Set(
      getTableColumns(sqlite, 'goods_catalog_candidates'),
    );

    if (!columns.has('first_seen_in')) {
      sqlite.run('ALTER TABLE goods_catalog_candidates ADD first_seen_in text');
    }

    if (!columns.has('note')) {
      sqlite.run('ALTER TABLE goods_catalog_candidates ADD note text');
    }
  }
};

// Credential health columns, added idempotently like the outbox columns below.
const repairAuthCredentialColumns = (sqlite: Database): void => {
  if (!hasTable(sqlite, 'auth_credentials')) return;
  const columns = new Set(getTableColumns(sqlite, 'auth_credentials'));
  const additions = [
    ['status', "text DEFAULT 'active' NOT NULL"],
    ['last_error', 'text'],
    ['validated_at', 'text'],
  ] as const;
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      sqlite.run(`ALTER TABLE auth_credentials ADD ${name} ${definition}`);
    }
  }
};

// The rows were the main player's; the two-day event applies to everyone.
const rebuildBuffsSnapshotWithPlayer = (
  sqlite: Database,
  mainPlayerId: string | null,
): void => {
  sqlite.run(`CREATE TABLE buffs_snapshot_by_player (
    player text DEFAULT '${SHARED_BUFFS_PLAYER}' NOT NULL,
    buff_source text NOT NULL,
    buff_type text NOT NULL,
    buff_operation text DEFAULT 'percent' NOT NULL,
    buff_value integer DEFAULT 0 NOT NULL,
    PRIMARY KEY (player, buff_source, buff_type),
    CONSTRAINT buffs_snapshot_operation_check
      CHECK (buff_operation IN ('percent', 'multiply'))
  )`);
  sqlite
    .query(
      `INSERT INTO buffs_snapshot_by_player
        (player, buff_source, buff_type, buff_operation, buff_value)
      SELECT
        CASE WHEN buff_source = ?1 THEN ?2 ELSE ?3 END,
        buff_source, buff_type, buff_operation, buff_value
      FROM buffs_snapshot`,
    )
    .run(
      TWO_DAY_EVENT_BUFF_SOURCE,
      SHARED_BUFFS_PLAYER,
      mainPlayerId ?? SHARED_BUFFS_PLAYER,
    );
  sqlite.run('DROP TABLE buffs_snapshot');
  sqlite.run('ALTER TABLE buffs_snapshot_by_player RENAME TO buffs_snapshot');
};

const addPlayerColumn = (
  sqlite: Database,
  table: string,
  mainPlayerId: string | null,
): void => {
  if (getTableColumns(sqlite, table).includes('player')) return;
  sqlite.run(`ALTER TABLE ${table} ADD player text`);
  // Before players were tracked separately, this history was the main one's.
  if (mainPlayerId) {
    sqlite.query(`UPDATE ${table} SET player = ?1`).run(mainPlayerId);
  }
};

const findMainPlayerId = (sqlite: Database): string | null => {
  if (
    !hasTable(sqlite, 'players') ||
    !getTableColumns(sqlite, 'players').includes('is_main')
  )
    return null;
  return (
    sqlite
      .query<{ id: string }, []>('SELECT id FROM players WHERE is_main = 1')
      .get()?.id ?? null
  );
};

const PER_PLAYER_BUFF_TABLES = [
  'buffs_snapshot',
  'scouted_spots_history',
  'cooked_consumables_history',
  'weather_history',
] as const;

// Buffs, cooked consumables, and the location history belong to a player.
// The view is recreated every time because the ledger-replay restore above
// recreates its older, single-player form.
const repairPerPlayerBuffs = (sqlite: Database): void => {
  if (
    !PER_PLAYER_BUFF_TABLES.every((table): boolean => hasTable(sqlite, table))
  )
    return;
  sqlite.transaction((): void => {
    sqlite.run('DROP VIEW IF EXISTS buffs_projection');
    const mainPlayerId = findMainPlayerId(sqlite);
    if (!getTableColumns(sqlite, 'buffs_snapshot').includes('player')) {
      rebuildBuffsSnapshotWithPlayer(sqlite, mainPlayerId);
    }
    addPlayerColumn(sqlite, 'scouted_spots_history', mainPlayerId);
    addPlayerColumn(sqlite, 'cooked_consumables_history', mainPlayerId);
    sqlite.run(`
      CREATE INDEX IF NOT EXISTS scouted_spots_history_player_status_idx
      ON scouted_spots_history (player, status, started_at)
    `);
    sqlite.run(`CREATE VIEW buffs_projection AS ${BUFFS_PROJECTION_VIEW_SQL}`);
  })();
};

const PLAYER_REFERENCE_TABLES = [
  'observations',
  'command_executions',
  'drill_runs',
  'player_settings',
  'outgoing_commands',
] as const;

const addPlayerIdentityColumns = (sqlite: Database): void => {
  const columns = new Set(getTableColumns(sqlite, 'players'));
  const additions = [
    ['twitch_user_id', 'text'],
    ['is_main', 'integer DEFAULT 0 NOT NULL'],
    ['enabled', 'integer DEFAULT 1 NOT NULL'],
  ] as const;
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      sqlite.run(`ALTER TABLE players ADD ${name} ${definition}`);
    }
  }
};

// Players used to be keyed by their numeric Twitch user ID. They are keyed by
// `@login` now, with the user ID kept in `twitch_user_id`. This is repair code
// rather than a migration because it must check the current schema, and
// `outgoing_commands.player_id` itself is added by repair code. The oldest
// player becomes the main one.
const repairPlayerIdentity = (sqlite: Database): void => {
  if (!hasTable(sqlite, 'players')) return;
  const migrated = getTableColumns(sqlite, 'players').includes(
    'twitch_user_id',
  );
  sqlite.transaction((): void => {
    addPlayerIdentityColumns(sqlite);
    if (!migrated) {
      for (const table of PLAYER_REFERENCE_TABLES) {
        if (!getTableColumns(sqlite, table).includes('player_id')) continue;
        sqlite.run(`
          UPDATE ${table}
          SET player_id = (
            SELECT '@' || twitch_login FROM players
            WHERE players.id = ${table}.player_id
          )
          WHERE player_id IN (SELECT id FROM players)
        `);
      }
      sqlite.run(`
        UPDATE players
        SET twitch_user_id = id, id = '@' || twitch_login
      `);
      sqlite.run(`
        UPDATE players SET is_main = 1
        WHERE rowid = (SELECT min(rowid) FROM players)
          AND NOT EXISTS (SELECT 1 FROM players WHERE is_main = 1)
      `);
    }
    sqlite.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS players_twitch_user_id_unique
      ON players (twitch_user_id)
    `);
    sqlite.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS players_main_unique
      ON players (is_main) WHERE is_main = 1
    `);
  })();
};

// `fish_catches` used to repeat each kind's emoji, section, and rarity per
// player. It is keyed by kind ID now, and the kinds live in `fish_kinds`,
// where players' rows only disagree when one is still empty. The
// achievements-tier estimate put every catch it could not name on Бичок; they
// move to `generic_fish`, and Бичок keeps the one the aquarium proves. This is
// repair code because it must check the table's current shape.
const repairFishCatchesByKind = (sqlite: Database): void => {
  if (
    !hasTable(sqlite, 'fish_kinds') ||
    !getTableColumns(sqlite, 'fish_catches').includes('fish_name')
  )
    return;
  sqlite.transaction((): void => {
    sqlite.run(`
      INSERT OR IGNORE INTO fish_kinds
        (name, emoji, aquarium_group, rarity, created_at, updated_at)
      SELECT
        kind.fish_name,
        (SELECT emoji FROM fish_catches
          WHERE fish_name = kind.fish_name AND emoji IS NOT NULL
          ORDER BY updated_at DESC LIMIT 1),
        (SELECT aquarium_group FROM fish_catches
          WHERE fish_name = kind.fish_name AND aquarium_group IS NOT NULL
          ORDER BY updated_at DESC LIMIT 1),
        (SELECT rarity FROM fish_catches
          WHERE fish_name = kind.fish_name AND rarity IS NOT NULL
          ORDER BY updated_at DESC LIMIT 1),
        min(kind.created_at),
        max(kind.updated_at)
      FROM fish_catches AS kind
      GROUP BY kind.fish_name
      ORDER BY min(kind.created_at), kind.fish_name
    `);
    sqlite.run(`CREATE TABLE fish_catches_by_kind (
      player_id text NOT NULL,
      fish_id integer NOT NULL REFERENCES fish_kinds (id),
      count integer DEFAULT 0 NOT NULL CHECK (count >= 0),
      max_fur integer,
      max_xp integer,
      notes text,
      last_message_id text,
      created_at text NOT NULL,
      updated_at text NOT NULL,
      PRIMARY KEY (player_id, fish_id)
    )`);
    sqlite.run(`
      INSERT INTO fish_catches_by_kind
        (player_id, fish_id, count, max_fur, max_xp, notes, last_message_id,
          created_at, updated_at)
      SELECT
        catch.player_id, kind.id, catch.count, catch.max_fur, catch.max_xp,
        catch.notes, catch.last_message_id, catch.created_at, catch.updated_at
      FROM fish_catches AS catch
      JOIN fish_kinds AS kind ON kind.name = catch.fish_name
    `);
    const filler = `fish_id = (SELECT id FROM fish_kinds WHERE name = 'Бичок')
      AND notes LIKE 'estimate%' AND count > 1`;
    sqlite.run(`
      INSERT INTO fish_catches_by_kind
        (player_id, fish_id, count, notes, created_at, updated_at)
      SELECT player_id, 1, count - 1, notes, created_at, updated_at
      FROM fish_catches_by_kind
      WHERE ${filler}
    `);
    sqlite.run(`UPDATE fish_catches_by_kind SET count = 1 WHERE ${filler}`);
    sqlite.run('DROP TABLE fish_catches');
    sqlite.run('ALTER TABLE fish_catches_by_kind RENAME TO fish_catches');
  })();
};

// A `generic_fish` row is the game's catch total at the cutoff in its notes
// minus the named kinds, so it holds that player's trash until then. Trash
// seen in observations moves to the `trash` kind; trash after the cutoff is
// new and only added. Once any trash is counted this has run, and a rerun
// before that moves nothing.
const repairTrashCatches = (sqlite: Database): void => {
  const trash = sqlite
    .query<{ id: number }, []>("SELECT id FROM fish_kinds WHERE name = 'trash'")
    .get();
  if (
    !trash ||
    !getTableColumns(sqlite, 'fish_catches').includes('fish_id') ||
    sqlite
      .query<{ found: number }, [number]>(
        'SELECT 1 AS found FROM fish_catches WHERE fish_id = ?1',
      )
      .get(trash.id) !== null
  )
    return;
  const seenTrash = `FROM observations
    WHERE kind = 'game' AND type = 'caught-trash'
      AND player_id IN (SELECT id FROM players)`;
  sqlite.transaction((): void => {
    sqlite.run(`
      UPDATE fish_catches
      SET count = max(0, count - (
          SELECT count(*) ${seenTrash}
            AND player_id = fish_catches.player_id
            AND occurred_at <= substr(
              fish_catches.notes, instr(fish_catches.notes, 'cutoff ') + 7, 24
            )
        )),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE fish_id = 1 AND instr(notes, 'cutoff ') > 0
    `);
    sqlite
      .query(
        `INSERT INTO fish_catches
          (player_id, fish_id, count, last_message_id, created_at, updated_at)
        SELECT player_id, ?1, count(*),
          (SELECT message_id ${seenTrash} AND player_id = seen.player_id
            ORDER BY occurred_at DESC LIMIT 1),
          min(occurred_at), max(occurred_at)
        FROM (SELECT player_id, occurred_at ${seenTrash}) AS seen
        GROUP BY player_id`,
      )
      .run(trash.id);
  })();
};

// Ownership columns for dispatcher commands, added idempotently so a rebuilt
// migration ledger can replay the dispatcher migration safely.
const repairDispatcherOutboxColumns = (
  sqlite: Database,
  existing: Set<string>,
): void => {
  for (const column of [
    'player_id',
    'execution_id',
    'expires_at',
    'delivery_mode',
    'first_attempt_at',
  ]) {
    if (!existing.has(column)) {
      sqlite.run(`ALTER TABLE outgoing_commands ADD ${column} text`);
    }
  }
  sqlite.run(`
    CREATE INDEX IF NOT EXISTS outgoing_commands_execution_idx
    ON outgoing_commands (execution_id)
  `);
  // Reply matching's echo lookup; the sent and last-attempt moments are
  // indexed by a migration.
  sqlite.run(`
    CREATE INDEX IF NOT EXISTS outgoing_commands_first_attempt_at_idx
    ON outgoing_commands (first_attempt_at)
  `);
};

const repairMessageSchedulerSchema = (sqlite: Database): void => {
  if (hasTable(sqlite, 'scheduler_pauses')) {
    const pauseColumns = new Set(getTableColumns(sqlite, 'scheduler_pauses'));
    if (!pauseColumns.has('scope')) {
      sqlite.run(
        "ALTER TABLE scheduler_pauses ADD scope text DEFAULT 'normal' NOT NULL",
      );
    }
    if (!pauseColumns.has('player_id')) {
      sqlite.run('ALTER TABLE scheduler_pauses ADD player_id text');
    }
  }

  // Legacy tables are repaired only until the migration that drops them runs.
  if (hasTable(sqlite, 'outgoing_messages')) {
    const columns = new Set(getTableColumns(sqlite, 'outgoing_messages'));
    const additions = [
      ['skip_command_sending', 'integer DEFAULT 0 NOT NULL'],
      ['backend', "text DEFAULT 'ordinal' NOT NULL"],
      ['priority', 'integer DEFAULT 5 NOT NULL'],
      ['queue_position', 'integer DEFAULT 0 NOT NULL'],
      ['origin_occurrence_id', 'text'],
      ['origin_series_id', 'text'],
      ['rejection_reason', 'text'],
      ['next_attempt_at', 'text'],
      ['last_attempt_at', 'text'],
    ] as const;
    for (const [name, definition] of additions) {
      if (!columns.has(name))
        sqlite.run(`ALTER TABLE outgoing_messages ADD ${name} ${definition}`);
    }
    sqlite.run(`
      UPDATE outgoing_messages
      SET backend = 'ordinal', priority = coalesce(priority, 5),
          queue_position = CASE WHEN queue_position = 0 THEN id ELSE queue_position END,
          status = CASE WHEN status = 'sending' THEN 'pending' ELSE status END
      WHERE status IN ('pending', 'sending')
    `);
    sqlite.run(`
      CREATE INDEX IF NOT EXISTS outgoing_messages_scheduler_idx
      ON outgoing_messages (status, backend, priority, queue_position)
    `);
  }

  if (!hasTable(sqlite, 'outgoing_commands')) return;
  const outgoingCommandColumns = new Set(
    getTableColumns(sqlite, 'outgoing_commands'),
  );
  if (!outgoingCommandColumns.has('bot_processed_at')) {
    sqlite.run('ALTER TABLE outgoing_commands ADD bot_processed_at text');
  }
  sqlite.run(`
    CREATE INDEX IF NOT EXISTS outgoing_commands_unprocessed_idx
    ON outgoing_commands (bot_processed_at, status, sent_at, id)
  `);
  if (!outgoingCommandColumns.has('required_position')) {
    sqlite.run('ALTER TABLE outgoing_commands ADD required_position text');
  }
  repairDispatcherOutboxColumns(sqlite, outgoingCommandColumns);
  if (hasTable(sqlite, 'scheduled_actions')) {
    const scheduledActionColumns = new Set(
      getTableColumns(sqlite, 'scheduled_actions'),
    );
    if (!scheduledActionColumns.has('required_position')) {
      sqlite.run('ALTER TABLE scheduled_actions ADD required_position text');
    }
  }
};

export function assertCurrentSchemaForDrizzleBaseline(sqlite: Database): void {
  const existingTables = new Set(getExistingAppTables(sqlite));

  if (existingTables.size === 0) {
    return;
  }

  const missingTables = tableNames.filter(
    (tableName): boolean => !existingTables.has(tableName),
  );

  if (missingTables.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing tables: ${missingTables.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }

  const missingColumns = tableNames.flatMap((tableName): string[] => {
    const columns = new Set(getColumns(sqlite, tableName));

    return currentSchema[tableName]
      .filter((columnName): boolean => !columns.has(columnName))
      .map((columnName): string => `${tableName}.${columnName}`);
  });

  if (missingColumns.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing columns: ${missingColumns.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }

  const indexes = new Set(getIndexes(sqlite));
  const missingIndexes = currentIndexes.filter(
    (indexName): boolean => !indexes.has(indexName),
  );

  if (missingIndexes.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing indexes: ${missingIndexes.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }
}

export function runDatabaseMigrations(db: AppDatabase): void {
  const restoreCurrentHistory = prepareHistoryTablesForLedgerReplay(db.$client);
  ensureLegacyBuffHistoryTable(db.$client);
  ensureLegacyCurrentBuffsTable(db.$client);
  ensureInventoryMigrationTables(db.$client);
  addGoodsPriceColumnIfMissing(db.$client);
  repairGoodsIdentityColumn(db.$client);
  repairGoodsCatalogTables(db.$client);
  repairMessageSchedulerSchema(db.$client);
  repairAuthCredentialColumns(db.$client);
  assertCurrentSchemaForDrizzleBaseline(db.$client);
  try {
    migrate(db, { migrationsFolder });
  } finally {
    if (restoreCurrentHistory)
      restoreHistoryTablesAfterLedgerReplay(db.$client);
  }
  addGoodsPriceColumnIfMissing(db.$client);
  repairGoodsIdentityColumn(db.$client);
  repairGoodsCatalogTables(db.$client);
  syncCatalogGoods(db);
  repairMessageSchedulerSchema(db.$client);
  repairAuthCredentialColumns(db.$client);
  repairPlayerIdentity(db.$client);
  repairPerPlayerBuffs(db.$client);
  repairFishCatchesByKind(db.$client);
  repairTrashCatches(db.$client);
  addProfileReconciliationSuspectsIfMissing(db.$client);
}

export function getPendingDatabaseMigrationNames(db: AppDatabase): string[] {
  const available = readMigrationFiles({ migrationsFolder });
  if (!hasTable(db.$client, '__drizzle_migrations')) {
    return available.map((migration): string => migration.name);
  }

  if (!getTableColumns(db.$client, '__drizzle_migrations').includes('name')) {
    const latestApplied =
      db.$client
        .query<{ created_at: number | null }, []>(
          'SELECT max(created_at) AS created_at FROM __drizzle_migrations',
        )
        .get()?.created_at ?? 0;
    return available
      .filter((migration): boolean => migration.folderMillis > latestApplied)
      .map((migration): string => migration.name);
  }

  const applied = new Set(
    db.$client
      .query<{ name: string | null }, []>(
        'SELECT name FROM __drizzle_migrations',
      )
      .all()
      .map((migration): string | null => migration.name)
      .filter((name): name is string => name !== null),
  );

  return available
    .map((migration): string => migration.name)
    .filter((name): boolean => !applied.has(name));
}
