import type { BotsMessageType } from './bots-message-type.js';

export type MessageIngressPayload = {
  messageId: string;
  occuredAt: string;
  author: string;
  messageType: string | null;
  messageTypeFallback: string | null;
  messageTypeReason: string | null;
  message: string;
  fullMessage: string | null;
  addressee: string | null;
  nodeHTML: string;
};

export type MessageSource = 'addon' | (string & {});

export type OriginalMessageEvent = Omit<MessageIngressPayload, 'messageId'>;

export type MessageTransformedEvent = {
  messageType?: BotsMessageType | string;
} & Record<string, unknown>;

export type MessageEventEnvelope = {
  messageId: string;
  source: MessageSource;
  originalEvent: OriginalMessageEvent;
  transformedEvent: MessageTransformedEvent;
  serviceFields: {
    pipelineVersion: number;
    parseWarnings: string[];
    receivedAt: string;
    processedAt?: string;
    worker?: string;
  };
};

export type MessageJobData = {
  event: MessageEventEnvelope;
};
