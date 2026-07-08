import { asc, gt } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { chatMessages, type NewChatMessageRow } from '../schema.js';

export class ChatRepository {
  constructor(private readonly db: AppDatabase) {}

  async insertChatMessage(row: NewChatMessageRow) {
    await this.db
      .insert(chatMessages)
      .values({
        message_id: row.message_id,
        occured_at: row.occured_at,
        message_type: row.message_type,
        author: row.author ?? '',
        addressee: row.addressee,
        message: row.message,
      })
      .onConflictDoNothing();
  }

  async findChatMessagesAfterId(id: number, limit = 100) {
    return this.db
      .select()
      .from(chatMessages)
      .where(gt(chatMessages.id, id))
      .orderBy(asc(chatMessages.id))
      .limit(limit);
  }
}
