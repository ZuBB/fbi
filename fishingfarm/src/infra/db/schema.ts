import type { Generated, Insertable, Selectable, Updateable } from 'kysely';

export interface ChatMessagesTable {
  id: Generated<number>;
  occured_at: string;
  node_html: string;
  received_at: string;
  parse_status: 'pending' | 'processed';
  parsed_author: string | null;
  parsed_text: string | null;
  analysis_summary: string | null;
  analysis_payload: string | null;
  created_at: string;
  updated_at: string;
}

export interface DatabaseSchema {
  chat_messages: ChatMessagesTable;
}

export type ChatMessageRow = Selectable<ChatMessagesTable>;
export type NewChatMessageRow = Insertable<ChatMessagesTable>;
export type ChatMessageRowUpdate = Updateable<ChatMessagesTable>;
