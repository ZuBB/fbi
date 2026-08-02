import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

const HANDLER_NAME = 'author';

export const validateMessageAuthorHandler: MessageHandler = {
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const author = data.transformedEvent.author?.trim();
    return author ? data : null;
  },
};
