import { asc, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import type {
  NewOutgoingMessageRow,
  OutgoingMessageRow,
  OutgoingMessageStatus,
} from '../schema.js';
import { outgoingMessages } from '../schema.js';

export class OutgoingMessagesRepository {
  constructor(private readonly db: AppDatabase) {}

  async createOutgoingMessage(row: NewOutgoingMessageRow) {
    const result = await this.db
      .insert(outgoingMessages)
      .values({
        channel: row.channel,
        skip_command_sending: row.skipCommandSending === true ? 1 : 0,
        message: row.message,
      })
      .returning({ id: outgoingMessages.id });

    return result[0]!.id;
  }

  async findOutgoingMessageById(id: number) {
    const [row] = await this.db
      .select()
      .from(outgoingMessages)
      .where(eq(outgoingMessages.id, id))
      .limit(1);

    return row ?? null;
  }

  async markSending(id: number) {
    await this.db
      .update(outgoingMessages)
      .set({
        status: 'sending',
        attempt_count: sql`${outgoingMessages.attempt_count} + 1`,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markSent(id: number) {
    await this.db
      .update(outgoingMessages)
      .set({
        status: 'sent',
        updated_at: sql`CURRENT_TIMESTAMP`,
        sent_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markSkipped(id: number) {
    await this.db
      .update(outgoingMessages)
      .set({
        status: 'skipped',
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markFailed(id: number, error: string) {
    await this.db
      .update(outgoingMessages)
      .set({
        status: 'failed',
        last_error: error,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async findMessagesByStatus(status: OutgoingMessageStatus, limit = 100) {
    return this.db
      .select()
      .from(outgoingMessages)
      .where(eq(outgoingMessages.status, status))
      .orderBy(asc(outgoingMessages.id))
      .limit(limit);
  }
}
