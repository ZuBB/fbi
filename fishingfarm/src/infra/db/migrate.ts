import path from 'node:path';

import type { Database } from 'bun:sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import type { AppDatabase } from './client.js';

const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

const currentSchema = {
  chat_messages: [
    'id',
    'message_id',
    'occured_at',
    'message_type',
    'author',
    'addressee',
    'message',
  ],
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
  outgoing_messages: [
    'id',
    'channel',
    'message',
    'skip_command_sending',
    'status',
    'attempt_count',
    'last_error',
    'created_at',
    'updated_at',
    'sent_at',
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
  states: ['changed_at', 'valid_till', 'object_type', 'player', 'state'],
} as const;

const currentIndexes = [
  'chat_messages_message_id_unique',
  'auth_credentials_provider_user_purpose_unique',
  'outgoing_messages_status_id_idx',
  'fishing_police_questions_message_id_unique',
  'fishing_police_questions_status_addressee_deadline_idx',
  'states_object_type_player_changed_at_idx',
  'states_object_type_player_unique',
] as const;

type TableName = keyof typeof currentSchema;

type SqliteMasterRow = {
  name: string;
};

type TableColumnRow = {
  name: string;
};

const tableNames = Object.keys(currentSchema) as TableName[];

const getExistingAppTables = (sqlite: Database) => {
  const tablePlaceholders = tableNames.map(() => '?').join(', ');

  return sqlite
    .query<SqliteMasterRow, string[]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name IN (${tablePlaceholders})
    `)
    .all(...tableNames)
    .map((row) => row.name);
};

const getColumns = (sqlite: Database, tableName: TableName) => {
  return sqlite
    .query<TableColumnRow, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row) => row.name);
};

const getTableColumns = (sqlite: Database, tableName: string) => {
  return sqlite
    .query<TableColumnRow, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((row) => row.name);
};

const getIndexes = (sqlite: Database) => {
  return sqlite
    .query<SqliteMasterRow, []>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'index'
    `)
    .all()
    .map((row) => row.name);
};

const hasTable = (sqlite: Database, tableName: string) => {
  return sqlite
    .query<SqliteMasterRow, [string]>(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = ?1
    `)
    .get(tableName) !== null;
};

const addGoodsPriceColumnIfMissing = (sqlite: Database) => {
  if (!hasTable(sqlite, 'goods')) {
    return;
  }

  const columns = new Set(getTableColumns(sqlite, 'goods'));

  if (!columns.has('price')) {
    sqlite.run('ALTER TABLE goods ADD price integer');
  }
};

export function assertCurrentSchemaForDrizzleBaseline(sqlite: Database) {
  const existingTables = new Set(getExistingAppTables(sqlite));

  if (existingTables.size === 0) {
    return;
  }

  const missingTables = tableNames.filter((tableName) => !existingTables.has(tableName));

  if (missingTables.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing tables: ${missingTables.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }

  const missingColumns = tableNames.flatMap((tableName) => {
    const columns = new Set(getColumns(sqlite, tableName));

    return currentSchema[tableName]
      .filter((columnName) => !columns.has(columnName))
      .map((columnName) => `${tableName}.${columnName}`);
  });

  if (missingColumns.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing columns: ${missingColumns.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }

  const indexes = new Set(getIndexes(sqlite));
  const missingIndexes = currentIndexes.filter((indexName) => !indexes.has(indexName));

  if (missingIndexes.length > 0) {
    throw new Error(
      `SQLite schema is older than the Drizzle baseline. Missing indexes: ${missingIndexes.join(
        ', ',
      )}. Run the latest pre-Drizzle version once or recreate the DB.`,
    );
  }
}

export function runDatabaseMigrations(db: AppDatabase) {
  addGoodsPriceColumnIfMissing(db.$client);
  assertCurrentSchemaForDrizzleBaseline(db.$client);
  migrate(db, { migrationsFolder });
}
