import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { MESSAGE_TYPE_DETECTORS } from './02-message-type-detectors/index.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'message-type';
const detectBotMessageType = (
  message: string,
  originalMessageType: string | null,
): BotsMessageType => {
  for (const detector of MESSAGE_TYPE_DETECTORS) {
    const { check, type } = detector;
    const result = check(message, originalMessageType);

    if (!result) continue;

    return typeof type === 'string' ? type : type(message, originalMessageType);
  }

  return BotsMessageType.MISSING_TYPE;
};

export const detectBotMessageTypeHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent } = data;

    if (data.transformedEvent.author !== HOMKAS_FISHING_BOT_AUTHOR) {
      return data;
    }

    const { message, messageTypeString } = transformedEvent;
    const messageType = detectBotMessageType(message, messageTypeString);

    return {
      ...data,
      transformedEvent: {
        ...transformedEvent,
        messageType,
      },
    };
  },
};
