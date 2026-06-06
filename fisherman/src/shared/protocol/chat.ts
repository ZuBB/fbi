export enum MessageTypeReason {
  // either this message does not have dedicated container with message type,
  // or mesasge type is embedded in the message text
  MISSING_HOST = 'missing-host',
  // message type is not present in the container element
  MISSING_CONTENT_TEXT = 'missing-content-text',
  // 1st container seems to be a mention/addressee, not a message type
  CONTAINS_AT_SIGN = 'contains-at-sign',
  // text in message type container element is too long
  TOO_LONG = 'too-long',
  // text in message type container element does not match the expected format/content (emojis)
  INVALID_CHARS = 'invalid-chars',
}

export interface MessageDetails {
  author: string;
  messageType: string | null;
  messageTypeFallback: string | null;
  messageTypeReason: MessageTypeReason | null;
  message: string;
  fullMessage: string | null;
  addressee: string | null;
  nodeHTML: string;
};

export interface ChatEvent extends MessageDetails {
  messageId: string;
  occuredAt: Date;
};

export type SerializedChatEvent = Omit<ChatEvent, 'occuredAt'> & {
  occuredAt: string;
};

export type ChatSocketIncoming =
  | { type: 'ack'; messageId?: string }
  | { type: 'server.notice'; message: string };

export type ChatSocketOutgoing = SerializedChatEvent;
