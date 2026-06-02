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

export type ChatEventEnvelope = {
  messageId: string;
  source: ChatSource;
  originalEvent: OriginalChatEvent;
  transformedEvent: Record<string, unknown>;
  serviceFields: {
    pipelineVersion: number;
    parseWarnings: string[];
    receivedAt: string;
    processedAt?: string;
  };
};

export type ChatValidateJobData = {
  event: ChatEventEnvelope;
};

export type ChatPersistedJobData = {
  event: ChatEventEnvelope;
};
