export type ChatEvent = {
  occuredAt: Date;
  // nodeHTML: string;
  author: string;
  addressee?: string;
  message: string;
};

export type ChatSocketIncoming =
  | { type: 'ack'; messageId?: string }
  | { type: 'server.notice'; message: string };

export type ChatSocketOutgoing = ChatEvent;
