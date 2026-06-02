import type { Kysely } from 'kysely';

import type {
  ChatMessageRow,
  ChatMessageRowUpdate,
  DatabaseSchema,
  NewChatMessageRow,
} from '../../infra/db/schema.js';

export class ChatRepository {
  constructor(private readonly db: Kysely<DatabaseSchema>) {}

  async insertChatMessage(row: NewChatMessageRow) {
    const result = await this.db
      .insertInto('chat_messages')
      .values(row)
      .returning('id')
      .executeTakeFirstOrThrow();

    return Number(result.id);
  }

  async findChatMessageById(id: number): Promise<ChatMessageRow | undefined> {
    return this.db
      .selectFrom('chat_messages')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async updateChatMessage(id: number, patch: ChatMessageRowUpdate) {
    await this.db
      .updateTable('chat_messages')
      .set({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .where('id', '=', id)
      .executeTakeFirst();
  }
}
