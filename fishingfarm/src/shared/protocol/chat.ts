import { BotsMessageType } from './bots-message-type.js';
import { IncomingIrcMessageJobData } from './communicator.js';

export interface StateMeaning {
  objectType: string;
  state: Record<string, unknown>;
}

export type MessageTransformedEvent = {
  author: string | null;
  addressee: string | null;
  messageTypeString: string | null;
  messageType: BotsMessageType | null;
  message: string;
  meaning: StateMeaning | null;
};

export type MessageEventEnvelope = {
  messageId: string;
  occuredAt: string;
  originalEvent: IncomingIrcMessageJobData;
  transformedEvent: MessageTransformedEvent;
};
