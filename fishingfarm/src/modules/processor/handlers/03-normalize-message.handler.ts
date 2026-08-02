import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

const HANDLER_NAME = 'normalize-message';
const PREFIXES_TO_TRIM = [', ', ' !', ': '];

export const normalizeMessageHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent } = data;
    let message = transformedEvent.message;

    for (const prefix of PREFIXES_TO_TRIM) {
      if (message.startsWith(prefix)) {
        message = message.slice(prefix.length);
      }
    }

    return {
      ...data,
      transformedEvent: {
        ...data.transformedEvent,
        message,
      },
    };
  },
};
