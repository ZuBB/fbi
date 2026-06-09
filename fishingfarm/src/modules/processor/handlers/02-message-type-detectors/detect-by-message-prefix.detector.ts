import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { MESSAGE_TYPE_BY_MARKER } from '../_message-type-markers.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const MESSAGE_TYPE_MARKERS = Object
  .keys(MESSAGE_TYPE_BY_MARKER)
  .sort((left, right) => right.length - left.length);

export const detectByMessagePrefixDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MESSAGE_TYPE_MARKERS.some((marker) => {
      return message.startsWith(marker);
    });
  },
  type: (message: string, _messageType: string | null): BotsMessageType => {
    const marker = MESSAGE_TYPE_MARKERS
      .find((marker) => message.startsWith(marker))! as keyof typeof MESSAGE_TYPE_BY_MARKER;

    return MESSAGE_TYPE_BY_MARKER[marker];
  },
};
