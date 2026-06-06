import type { Database } from 'bun:sqlite';

import type {
  NewOutgoingMessageRow,
  OutgoingMessageRow,
  OutgoingMessageStatus,
} from '../schema.js';

export class OutgoingMessagesRepository {
  constructor(private readonly db: Database) {}

  async createOutgoingMessage(row: NewOutgoingMessageRow) {
    const result = this.db
      .query<never, NewOutgoingMessageRow>(`
        INSERT INTO outgoing_messages (
          channel,
          message
        )
        VALUES (
          $channel,
          $message
        )
      `)
      .run(row);

    return Number(result.lastInsertRowid);
  }

  async findOutgoingMessageById(id: number) {
    return this.db
      .query<OutgoingMessageRow, { id: number }>(`
        SELECT
          id,
          channel,
          message,
          status,
          attempt_count,
          last_error,
          created_at,
          updated_at,
          sent_at
        FROM outgoing_messages
        WHERE id = $id
        LIMIT 1
      `)
      .get({ id });
  }

  async markSending(id: number) {
    this.db
      .query<never, { id: number }>(`
        UPDATE outgoing_messages
        SET
          status = 'sending',
          attempt_count = attempt_count + 1,
          last_error = NULL,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $id
      `)
      .run({ id });
  }

  async markSent(id: number) {
    this.db
      .query<never, { id: number }>(`
        UPDATE outgoing_messages
        SET
          status = 'sent',
          updated_at = CURRENT_TIMESTAMP,
          sent_at = CURRENT_TIMESTAMP
        WHERE id = $id
      `)
      .run({ id });
  }

  async markFailed(id: number, error: string) {
    this.db
      .query<never, { id: number; error: string }>(`
        UPDATE outgoing_messages
        SET
          status = 'failed',
          last_error = $error,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $id
      `)
      .run({ id, error });
  }

  async findMessagesByStatus(status: OutgoingMessageStatus, limit = 100) {
    return this.db
      .query<OutgoingMessageRow, { status: OutgoingMessageStatus; limit: number }>(`
        SELECT
          id,
          channel,
          message,
          status,
          attempt_count,
          last_error,
          created_at,
          updated_at,
          sent_at
        FROM outgoing_messages
        WHERE status = $status
        ORDER BY id ASC
        LIMIT $limit
      `)
      .all({ status, limit });
  }
}
