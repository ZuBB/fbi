export interface ChatMessagesTable {
  id: number;
  message_id: string | null;
  author: string;
  message: string;
  addressee: string | null;
  message_type: string | null;
  node_html: string | null;
  occured_at: string;
  inserted_at: string;
}

export type ChatMessageRow = ChatMessagesTable;
export type NewChatMessageRow = Omit<ChatMessagesTable, 'id' | 'message_id'> & {
  message_id: string;
};
