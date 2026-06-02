export interface ChatMessagesTable {
  id: number;
  message_id: string | null;
  occured_at: string;
  message_type: string | null;
  author: string;
  addressee: string | null;
  message: string;
}

export type ChatMessageRow = ChatMessagesTable;
export type NewChatMessageRow = Omit<ChatMessagesTable, 'id' | 'message_id'> & {
  message_id: string;
};
