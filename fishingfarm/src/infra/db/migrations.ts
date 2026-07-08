import type { Database } from 'bun:sqlite';

type Migration = {
  id: string;
  up(db: Database): void;
};

type TableColumnInfo = {
  name: string;
  notnull: number;
};

const getTableColumns = (db: Database, tableName: string) => {
  return db
    .query<TableColumnInfo, []>(`PRAGMA table_info(${tableName})`)
    .all();
};

const hasColumn = (db: Database, tableName: string, columnName: string) => {
  return getTableColumns(db, tableName).some((row) => row.name === columnName);
};

const isColumnNotNull = (db: Database, tableName: string, columnName: string) => {
  return getTableColumns(db, tableName).some((row) => {
    return row.name === columnName && row.notnull === 1;
  });
};

const migrations: Migration[] = [
  {
    id: '20260607_001_add_player_to_states',
    up(db) {
      if (!hasColumn(db, 'states', 'player')) {
        db.run('ALTER TABLE states ADD COLUMN player TEXT');
      }
    },
  },
  {
    id: '20260607_002_make_state_valid_till_nullable',
    up(db) {
      if (!isColumnNotNull(db, 'states', 'valid_till')) {
        return;
      }

      db.run('ALTER TABLE states RENAME TO states_old_20260607_002');

      db.run(`
        CREATE TABLE states (
          changed_at TEXT NOT NULL,
          valid_till TEXT,
          object_type TEXT NOT NULL,
          player TEXT,
          state TEXT NOT NULL
        )
      `);

      db.run(`
        INSERT INTO states (
          changed_at,
          valid_till,
          object_type,
          player,
          state
        )
        SELECT
          changed_at,
          valid_till,
          object_type,
          player,
          state
        FROM states_old_20260607_002
      `);

      db.run('DROP TABLE states_old_20260607_002');
    },
  },
  {
    id: '20260708_001_add_skip_command_sending_to_outgoing_messages',
    up(db) {
      if (!hasColumn(db, 'outgoing_messages', 'skip_command_sending')) {
        db.run(
          'ALTER TABLE outgoing_messages ADD COLUMN skip_command_sending INTEGER NOT NULL DEFAULT 0',
        );
      }
    },
  },
];

const ensureMigrationsTable = (db: Database) => {
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const hasMigration = (db: Database, id: string) => {
  return db
    .query<{ id: string }, [string]>(`
      SELECT id
      FROM schema_migrations
      WHERE id = ?1
      LIMIT 1
    `)
    .get(id) !== null;
};

const markMigrationApplied = (db: Database, id: string) => {
  db
    .query<never, [string]>(`
      INSERT INTO schema_migrations (id)
      VALUES (?1)
    `)
    .run(id);
};

export const runMigrations = (db: Database) => {
  ensureMigrationsTable(db);

  for (const migration of migrations) {
    if (hasMigration(db, migration.id)) {
      continue;
    }

    db.run('BEGIN IMMEDIATE');

    try {
      migration.up(db);
      markMigrationApplied(db, migration.id);
      db.run('COMMIT');
    } catch (error) {
      db.run('ROLLBACK');
      throw error;
    }
  }
};
