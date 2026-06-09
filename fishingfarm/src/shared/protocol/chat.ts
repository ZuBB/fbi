import { BotsMessageType } from './bots-message-type.js';
import { IncomingIrcMessageJobData } from './communicator.js';

export interface StateMeaning {
  objectType: string;
  state: Record<string, unknown>;
}

export type MessageTypeCandidate = {
  source: '2x' | '1x';
  typeStr: string;
  message: string;
};

export type MessageTransformedEvent = {
  author: string | null;
  addressee: string | null;
  typeCandidates: MessageTypeCandidate[];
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
