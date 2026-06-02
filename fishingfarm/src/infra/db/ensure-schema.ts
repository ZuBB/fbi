import type { Database } from 'bun:sqlite';

type TableInfoRow = {
  name: string;
};

const getTableColumns = (db: Database, tableName: string) =>
  db
    .query<TableInfoRow, []>(`PRAGMA table_info(${tableName})`)
    .all()
    .map((column) => column.name);

const hasIndex = (db: Database, indexName: string) =>
  db
    .query<{ name: string }, [string]>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?1",
    )
    .get(indexName) !== null;

const hasTable = (db: Database, tableName: string) =>
  db
    .query<{ name: string }, [string]>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?1",
    )
    .get(tableName) !== null;

const ensureColumn = (
  db: Database,
  tableName: string,
  columnName: string,
  columnDefinition: string,
) => {
  const columns = new Set(getTableColumns(db, tableName));

  if (columns.has(columnName)) {
    return;
  }

  db.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinition}`);
};

const migrateLegacyRawChatMessages = (db: Database) => {
  if (!hasTable(db, 'raw_chat_messages')) {
    return;
  }

  db.run(`
    INSERT OR IGNORE INTO chat_messages (
      id,
      message_id,
      author,
      message,
      addressee,
      message_type,
      node_html,
      occured_at,
      inserted_at
    )
    SELECT
      id,
      NULL,
      COALESCE(author, ''),
      COALESCE(message, ''),
      addressee,
      message_type,
      node_html,
      occured_at,
      inserted_at
    FROM raw_chat_messages
  `);
};

export async function ensureSchema(db: Database) {
  db.run(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id TEXT,
      author TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      addressee TEXT,
      message_type TEXT,
      node_html TEXT,
      occured_at TEXT NOT NULL,
      inserted_at TEXT NOT NULL
    )
  `);

  ensureColumn(db, 'chat_messages', 'message_id', 'TEXT');
  ensureColumn(db, 'chat_messages', 'author', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'chat_messages', 'message', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'chat_messages', 'addressee', 'TEXT');
  ensureColumn(db, 'chat_messages', 'message_type', 'TEXT');
  ensureColumn(db, 'chat_messages', 'node_html', 'TEXT');
  ensureColumn(db, 'chat_messages', 'occured_at', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'chat_messages', 'inserted_at', `TEXT NOT NULL DEFAULT ''`);

  migrateLegacyRawChatMessages(db);

  if (!hasIndex(db, 'chat_messages_message_id_unique')) {
    db.run(`
      CREATE UNIQUE INDEX chat_messages_message_id_unique
      ON chat_messages (message_id)
      WHERE message_id IS NOT NULL
    `);
  }
}
