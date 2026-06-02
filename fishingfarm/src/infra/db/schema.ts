export interface ChatMessagesTable {
  id: number;
  message_id: string | null;
  occured_at: string;
  message_type: string | null;
  author: string;
  addressee: string | null;
  message: string;
  node_html: string | null;
  inserted_at: string;
}

export type ChatMessageRow = ChatMessagesTable;
export type NewChatMessageRow = Omit<
  ChatMessagesTable,
  'id' | 'message_id' | 'node_html' | 'inserted_at'
> & {
  message_id: string;
  node_html?: string | null;
  inserted_at?: string;
};
