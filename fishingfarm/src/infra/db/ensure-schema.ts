import type { Database } from 'bun:sqlite';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../shared/config/chat.js';

const BOT_MESSAGE_TYPE_CHECK = `author != '${HOMKAS_FISHING_BOT_AUTHOR}' OR message_type IS NOT NULL`;

const hasIndex = (db: Database, indexName: string) =>
  db
    .query<{ name: string }, [string]>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?1",
    )
    .get(indexName) !== null;

export async function ensureSchema(db: Database) {
  db.run(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id TEXT,
      occured_at TEXT NOT NULL DEFAULT '',
      message_type TEXT,
      author TEXT NOT NULL DEFAULT '',
      addressee TEXT,
      message TEXT NOT NULL DEFAULT '',
      CHECK (${BOT_MESSAGE_TYPE_CHECK})
    )
  `);

  if (!hasIndex(db, 'chat_messages_message_id_unique')) {
    db.run(`
      CREATE UNIQUE INDEX chat_messages_message_id_unique
      ON chat_messages (message_id)
      WHERE message_id IS NOT NULL
    `);
  }
}
