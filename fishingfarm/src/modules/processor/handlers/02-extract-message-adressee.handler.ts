import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'extract-message-adressee';
const ADDRESSEE_REGEX = /@(\b[A-Za-z0-9_]+\b)/u;

type AddresseeMatch = {
  addressee: string;
  message: string;
};

const extractAddressee = (message: string): AddresseeMatch => {
  const addressee = message.match(ADDRESSEE_REGEX)![0];
  const messageWithoutAddressee = message.startsWith(addressee)
    ? message.slice(addressee.length).trim()
    : message;

  return { addressee, message: messageWithoutAddressee };
};

export const extractMessageAdresseeHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const { transformedEvent, originalEvent: { message } } = data;

    if (!message.includes('@')) {
      return data;
    }

    let addressee = '';

    const typeCandidates = transformedEvent.typeCandidates.map((candidate) => {
      const extracted = extractAddressee(candidate.message);
      const { addressee: addresseeCandidate, message: messageCandidate } = extracted;
      addressee = addresseeCandidate;

      return { ...candidate, message: messageCandidate };
    });

    return {
      ...data,
      transformedEvent: {
        ...transformedEvent,
        addressee,
        typeCandidates,
      },
    };
  },
};
