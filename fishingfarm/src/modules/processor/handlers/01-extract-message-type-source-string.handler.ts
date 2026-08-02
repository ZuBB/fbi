import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

const HANDLER_NAME = 'extract-message-type-source-string';
const MESSAGE_TYPE_START_REGEX =
  /^\p{Extended_Pictographic}(?:\uFE0F)?(?: ?\p{Extended_Pictographic}(?:\uFE0F)?)*/u;

export const extractMessageTypeSourceStringHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const {
      originalEvent: { message },
    } = data;
    const messageTypeString =
      message.match(MESSAGE_TYPE_START_REGEX)?.[0] ?? null;

    if (!messageTypeString) {
      return data;
    }

    const messageWithoutMessageType = message
      .slice(messageTypeString.length)
      .trim();

    return {
      ...data,
      transformedEvent: {
        ...data.transformedEvent,
        messageTypeString,
        message: messageWithoutMessageType,
      },
    };
  },
};
