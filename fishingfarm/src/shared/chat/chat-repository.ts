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
          author: string;
          message: string;
          addressee: string | null;
          messageType: string | null;
          nodeHtml: string | null;
          occuredAt: string;
          insertedAt: string;
        }
      >(`
        INSERT INTO chat_messages (
          message_id,
          author,
          message,
          addressee,
          message_type,
          node_html,
          occured_at,
          inserted_at
        )
        VALUES (
          $messageId,
          $author,
          $message,
          $addressee,
          $messageType,
          $nodeHtml,
          $occuredAt,
          $insertedAt
        )
        ON CONFLICT DO NOTHING
      `)
      .run({
        messageId: row.message_id,
        author: row.author,
        message: row.message,
        addressee: row.addressee,
        messageType: row.message_type,
        nodeHtml: row.node_html ?? null,
        occuredAt: row.occured_at,
        insertedAt: row.inserted_at,
      });
  }

  async findChatMessagesAfterId(id: number, limit = 100) {
    return this.db
      .query<NewChatMessageRow & { id: number }, { id: number; limit: number }>(`
        SELECT
          id,
          message_id,
          author,
          message,
          addressee,
          message_type,
          node_html,
          occured_at,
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
