import type { Database } from 'bun:sqlite';

import type { NewChatMessageRow } from '../../infra/db/schema.js';

export class ChatRepository {
  constructor(private readonly db: Database) {}

  async insertChatMessage(row: NewChatMessageRow) {
    this.db
      .query<
        never,
        {
          messageId: string;
          occuredAt: string;
          messageType: string | null;
          author: string;
          addressee: string | null;
          message: string;
        }
      >(`
        INSERT INTO chat_messages (
          message_id,
          occured_at,
          message_type,
          author,
          addressee,
          message
        )
        VALUES (
          $messageId,
          $occuredAt,
          $messageType,
          $author,
          $addressee,
          $message
        )
        ON CONFLICT DO NOTHING
      `)
      .run({
        messageId: row.message_id,
        occuredAt: row.occured_at,
        messageType: row.message_type,
        author: row.author,
        addressee: row.addressee,
        message: row.message,
      });
  }

  async findChatMessagesAfterId(id: number, limit = 100) {
    return this.db
      .query<NewChatMessageRow & { id: number }, { id: number; limit: number }>(`
        SELECT
          id,
          message_id,
          occured_at,
          message_type,
          author,
          addressee,
          message,
          node_html,
          inserted_at
        FROM chat_messages
        WHERE id > $id
        ORDER BY id ASC
        LIMIT $limit
      `)
      .all({
        id,
        limit,
      });
  }
}
