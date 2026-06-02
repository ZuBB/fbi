import type { BotsMessageType } from './bots-message-type.js';

export type ChatIngressPayload = {
  messageId: string;
  occuredAt: string;
  author: string;
  message: string;
  addressee: string | null;
  messageType: string | null;
  nodeHTML: string;
};

export type ChatSource = 'addon' | (string & {});

export type OriginalChatEvent = Omit<ChatIngressPayload, 'messageId'>;

export type ChatTransformedEvent = {
  messageType?: BotsMessageType | string;
} & Record<string, unknown>;

export type ChatEventEnvelope = {
  messageId: string;
  source: ChatSource;
  originalEvent: OriginalChatEvent;
  transformedEvent: ChatTransformedEvent;
  serviceFields: {
    pipelineVersion: number;
    parseWarnings: string[];
    receivedAt: string;
    processedAt?: string;
    worker?: string;
  };
};

export type ChatJobData = {
  event: ChatEventEnvelope;
};
