import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'normalize-message';
const PREFIXES_TO_TRIM = [', ', ' !', ': '];

const normalizeMessage = (message: string) => {
  let normalizedMessage = message;

  for (const prefix of PREFIXES_TO_TRIM) {
    if (normalizedMessage.startsWith(prefix)) {
      normalizedMessage = normalizedMessage.slice(prefix.length);
    }
  }

  return normalizedMessage;
};

export const normalizeMessageHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent } = data;

    return {
      ...data,
      transformedEvent: {
        ...data.transformedEvent,
        typeCandidates: transformedEvent.typeCandidates.map((candidate) => ({
          ...candidate,
          message: normalizeMessage(candidate.message),
        })),
      },
    };
  },
};
