import type {
  MessageEventEnvelope,
  MessageTypeCandidate,
} from '../../../shared/protocol/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'extract-message-type-source-string';
const REGEX_SINGLE_MARKER = /^\p{Extended_Pictographic}(?:\uFE0F)?/u;
const REGEX_DOUBLE_MARKERS =
  /^\p{Extended_Pictographic}(?:\uFE0F)? ?\p{Extended_Pictographic}(?:\uFE0F)?/u;

const toCandidate = (
  source: MessageTypeCandidate['source'],
  message: string,
  matchedTypeStr: string | undefined,
): MessageTypeCandidate | null => {
  if (!matchedTypeStr) {
    return null;
  }

  return {
    source,
    typeStr: matchedTypeStr,
    message: message.slice(matchedTypeStr.length).trim(),
  };
};

export const extractMessageTypeSourceStringHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { originalEvent: { message } } = data;
    const candidates = [
      toCandidate('2x', message, message.match(REGEX_DOUBLE_MARKERS)?.[0]),
      toCandidate('1x', message, message.match(REGEX_SINGLE_MARKER)?.[0]),
    ].filter((candidate): candidate is MessageTypeCandidate => candidate !== null);

    return {
      ...data,
      transformedEvent: {
        ...data.transformedEvent,
        typeCandidates: candidates,
      },
    };
  },
};
