import { asc, eq, sql } from 'drizzle-orm';

const SENDING_VALUE = 'sending';
const SENT_VALUE = 'sent';
const SKIPPED_VALUE = 'skipped';
const FAILED_VALUE = 'failed';
const DEFAULT_QUERY_LIMIT = 100;

import type { AppDatabase } from '../client.js';
import type {
  NewOutgoingMessageRow,
  OutgoingMessageStatus,
} from '../schema.js';
import { outgoingMessages } from '../schema.js';

export class OutgoingMessagesRepository {
  constructor(private readonly db: AppDatabase) {}

  async createOutgoingMessage(row: NewOutgoingMessageRow): Promise<number> {
    const result = await this.db
      .insert(outgoingMessages)
      .values({
        channel: row.channel,
        skip_command_sending: row.skipCommandSending === true ? 1 : 0,
        message: row.message,
      })
      .returning({ id: outgoingMessages.id });

    return result[0].id;
  }

  async findOutgoingMessageById(id: number): Promise<{
    id: number;
    channel: string;
    message: string;
    skip_command_sending: number;
    backend: 'urgent' | 'ordinal';
    priority: number;
    queue_position: number;
    origin_occurrence_id: string | null;
    origin_series_id: string | null;
    status:
      | 'pending'
      | 'sending'
      | 'sent'
      | 'failed'
      | 'delivery_unknown'
      | 'skipped'
      | 'rejected'
      | 'cancelled';
    attempt_count: number;
    last_error: string | null;
    rejection_reason: string | null;
    next_attempt_at: string | null;
    last_attempt_at: string | null;
    created_at: string;
    updated_at: string;
    sent_at: string | null;
  }> {
    const [row] = await this.db
      .select()
      .from(outgoingMessages)
      .where(eq(outgoingMessages.id, id))
      .limit(1);

    return row ?? null;
  }

  async markSending(id: number): Promise<void> {
    await this.db
      .update(outgoingMessages)
      .set({
        status: SENDING_VALUE,
        attempt_count: sql`${outgoingMessages.attempt_count} + 1`,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markSent(id: number): Promise<void> {
    await this.db
      .update(outgoingMessages)
      .set({
        status: SENT_VALUE,
        updated_at: sql`CURRENT_TIMESTAMP`,
        sent_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markSkipped(id: number): Promise<void> {
    await this.db
      .update(outgoingMessages)
      .set({
        status: SKIPPED_VALUE,
        last_error: null,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async markFailed(id: number, error: string): Promise<void> {
    await this.db
      .update(outgoingMessages)
      .set({
        status: FAILED_VALUE,
        last_error: error,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(outgoingMessages.id, id));
  }

  async findMessagesByStatus(
    status: OutgoingMessageStatus,
    limit = DEFAULT_QUERY_LIMIT,
  ): Promise<
    {
      id: number;
      channel: string;
      message: string;
      skip_command_sending: number;
      backend: 'urgent' | 'ordinal';
      priority: number;
      queue_position: number;
      origin_occurrence_id: string | null;
      origin_series_id: string | null;
      status:
        | 'pending'
        | 'sending'
        | 'sent'
        | 'failed'
        | 'delivery_unknown'
        | 'skipped'
        | 'rejected'
        | 'cancelled';
      attempt_count: number;
      last_error: string | null;
      rejection_reason: string | null;
      next_attempt_at: string | null;
      last_attempt_at: string | null;
      created_at: string;
      updated_at: string;
      sent_at: string | null;
    }[]
  > {
    return this.db
      .select()
      .from(outgoingMessages)
      .where(eq(outgoingMessages.status, status))
      .orderBy(asc(outgoingMessages.id))
      .limit(limit);
  }
}
