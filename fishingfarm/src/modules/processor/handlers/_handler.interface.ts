import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';

export type MessageHandlerResult = MessageEventEnvelope | null;

export interface MessageHandler {
  name: string;
  handle(
    data: MessageEventEnvelope,
  ): Promise<MessageHandlerResult> | MessageHandlerResult;
}
