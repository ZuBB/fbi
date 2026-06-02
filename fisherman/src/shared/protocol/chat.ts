export interface MessageDetails {
  author: string;
  message: string;
  messageType: string | null;
  addressee: string | null;
  nodeHTML: string;
};

export interface ChatEvent extends MessageDetails {
  messageId: string;
  occuredAt: Date;
};

export type ChatSocketIncoming =
  | { type: 'ack'; messageId?: string }
  | { type: 'server.notice'; message: string };

export type ChatSocketOutgoing = ChatEvent;
