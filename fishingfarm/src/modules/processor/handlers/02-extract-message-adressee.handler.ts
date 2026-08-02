import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

const ADDRESSEE_PREFIX = '@';

const HANDLER_NAME = 'extract-message-adressee';
const ADDRESSEE_REGEX = /@(\b[A-Za-z0-9_]+\b)/u;

type AddresseeMatch = {
  addressee: string;
  message: string;
};

const extractAddressee = (message: string): AddresseeMatch | null => {
  const match = message.match(ADDRESSEE_REGEX);

  if (!match || match.index === undefined) {
    return null;
  }

  const addressee = match[0].toLowerCase();
  const messageWithoutAddressee = message.startsWith(addressee)
    ? message.slice(addressee.length).trim()
    : message;

  return { addressee, message: messageWithoutAddressee };
};

export const extractMessageAdresseeHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { message } = data.transformedEvent;

    if (!message.includes(ADDRESSEE_PREFIX)) {
      return data;
    }

    const extracted = extractAddressee(message);

    if (!extracted) {
      return data;
    }

    return {
      ...data,
      transformedEvent: {
        ...data.transformedEvent,
        ...extracted,
      },
    };
  },
};
