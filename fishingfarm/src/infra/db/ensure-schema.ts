import type { Database } from 'bun:sqlite';

import { HOMKAS_FISHING_BOT_AUTHOR } from '../../shared/constants/chat.js';
import { runMigrations } from './migrations.js';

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

  db.run(`
    CREATE TABLE IF NOT EXISTS auth_credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL,
      purpose TEXT NOT NULL,
      username TEXT NOT NULL,
      user_id TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      scopes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  if (!hasIndex(db, 'auth_credentials_provider_user_purpose_unique')) {
    db.run(`
      CREATE UNIQUE INDEX auth_credentials_provider_user_purpose_unique
      ON auth_credentials (provider, user_id, purpose)
    `);
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS outgoing_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      message TEXT NOT NULL,
      skip_command_sending INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      sent_at TEXT
    )
  `);

  if (!hasIndex(db, 'outgoing_messages_status_id_idx')) {
    db.run(`
      CREATE INDEX outgoing_messages_status_id_idx
      ON outgoing_messages (status, id)
    `);
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS fishing_police_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id TEXT NOT NULL,
      addressee TEXT,
      question TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      puzzle_type TEXT,
      answers TEXT NOT NULL DEFAULT '[]',
      asked_at TEXT NOT NULL,
      deadline_at TEXT NOT NULL,
      closed_at TEXT
    )
  `);

  if (!hasIndex(db, 'fishing_police_questions_message_id_unique')) {
    db.run(`
      CREATE UNIQUE INDEX fishing_police_questions_message_id_unique
      ON fishing_police_questions (message_id)
    `);
  }

  if (!hasIndex(db, 'fishing_police_questions_status_addressee_deadline_idx')) {
    db.run(`
      CREATE INDEX fishing_police_questions_status_addressee_deadline_idx
      ON fishing_police_questions (status, addressee, deadline_at)
    `);
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS states (
      changed_at TEXT NOT NULL,
      valid_till TEXT,
      object_type TEXT NOT NULL,
      player TEXT,
      state TEXT NOT NULL
    )
  `);

  runMigrations(db);

  if (!hasIndex(db, 'states_object_type_player_changed_at_idx')) {
    db.run(`
      CREATE INDEX states_object_type_player_changed_at_idx
      ON states (object_type, player, changed_at)
    `);
  }

  if (!hasIndex(db, 'states_object_type_player_unique')) {
    db.run(`
      CREATE UNIQUE INDEX states_object_type_player_unique
      ON states (object_type, player)
      WHERE player IS NOT NULL
    `);
  }
}
