import { HOMKAS_FISHING_BOT_AUTHOR } from '../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { MESSAGE_TYPE_DETECTORS } from './02-message-type-detectors/index.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'message-type';

type DetectionCandidate = {
  message: string;
  typeStr: string | null;
};

type DetectionResult = {
  message: string;
  messageType: BotsMessageType;
};

const detectBotMessageType = (
  candidates: DetectionCandidate[],
  message: string,
): DetectionResult => {
  for (const candidate of candidates) {
    for (const detector of MESSAGE_TYPE_DETECTORS) {
      const { check, type } = detector;
      const result = check(candidate.message, candidate.typeStr);

      if (!result) continue;

      return {
        message: candidate.message,
        messageType: typeof type === 'string'
          ? type
          : type(candidate.message, candidate.typeStr),
      };
    }
  }

  return { message, messageType: BotsMessageType.MISSING_TYPE };
};

export const detectBotMessageTypeHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent, originalEvent: { message } } = data;

    if (data.transformedEvent.author !== HOMKAS_FISHING_BOT_AUTHOR) {
      return data;
    }

    const detected = detectBotMessageType(transformedEvent.typeCandidates, message);

    return {
      ...data,
      transformedEvent: {
        ...transformedEvent,
        ...detected,
      },
    };
  },
};
