import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { ChatRepository } from '../../../infra/db/index.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

type CreatePersistMessageHandlerOptions = {
  chatRepository: ChatRepository;
};

const HANDLER_NAME = 'persist';

export function createPersistMessageHandler({
  chatRepository,
}: CreatePersistMessageHandlerOptions): MessageHandler {
  return {
    name: HANDLER_NAME,
    async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
      const { messageId, occuredAt, transformedEvent } = data;
      const { messageType, author, addressee, message } = transformedEvent;

      await chatRepository.insertChatMessage({
        message_id: messageId,
        occured_at: occuredAt,
        message_type: messageType ?? null,
        author,
        addressee,
        message,
      });

      return data;
    },
  };
}
