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
      .query<never, [string, number, string]>(`
        INSERT INTO outgoing_messages (
          channel,
          skip_command_sending,
          message
        )
        VALUES (
          ?1,
          ?2,
          ?3
        )
      `)
      .run(row.channel, row.skipCommandSending === true ? 1 : 0, row.message);

    return Number(result.lastInsertRowid);
  }

  async findOutgoingMessageById(id: number) {
    return this.db
      .query<OutgoingMessageRow, [number]>(`
        SELECT
          id,
          channel,
          message,
          skip_command_sending,
          status,
          attempt_count,
          last_error,
          created_at,
          updated_at,
          sent_at
        FROM outgoing_messages
        WHERE id = ?1
        LIMIT 1
      `)
      .get(id);
  }

  async markSending(id: number) {
    this.db
      .query<never, [number]>(`
        UPDATE outgoing_messages
        SET
          status = 'sending',
          attempt_count = attempt_count + 1,
          last_error = NULL,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?1
      `)
      .run(id);
  }

  async markSent(id: number) {
    this.db
      .query<never, [number]>(`
        UPDATE outgoing_messages
        SET
          status = 'sent',
          updated_at = CURRENT_TIMESTAMP,
          sent_at = CURRENT_TIMESTAMP
        WHERE id = ?1
      `)
      .run(id);
  }

  async markSkipped(id: number) {
    this.db
      .query<never, [number]>(`
        UPDATE outgoing_messages
        SET
          status = 'skipped',
          last_error = NULL,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?1
      `)
      .run(id);
  }

  async markFailed(id: number, error: string) {
    this.db
      .query<never, [string, number]>(`
        UPDATE outgoing_messages
        SET
          status = 'failed',
          last_error = ?1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?2
      `)
      .run(error, id);
  }

  async findMessagesByStatus(status: OutgoingMessageStatus, limit = 100) {
    return this.db
      .query<OutgoingMessageRow, [OutgoingMessageStatus, number]>(`
        SELECT
          id,
          channel,
          message,
          skip_command_sending,
          status,
          attempt_count,
          last_error,
          created_at,
          updated_at,
          sent_at
        FROM outgoing_messages
        WHERE status = ?1
        ORDER BY id ASC
        LIMIT ?2
      `)
      .all(status, limit);
  }
}
