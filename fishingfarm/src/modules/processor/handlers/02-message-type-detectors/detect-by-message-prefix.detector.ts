import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { MESSAGE_TYPE_BY_MARKER } from '../_message-type-markers.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const MESSAGE_TYPE_MARKERS = Object.keys(MESSAGE_TYPE_BY_MARKER);

export const detectByMessagePrefixDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MESSAGE_TYPE_MARKERS.some((marker) => {
      return message.startsWith(marker);
    });
  },
  type: (message: string, _messageType: string | null): BotsMessageType => {
    const matchedMarker = MESSAGE_TYPE_MARKERS.find(
      (candidate) => message.startsWith(candidate),
    )! as keyof typeof MESSAGE_TYPE_BY_MARKER;

    return MESSAGE_TYPE_BY_MARKER[matchedMarker];
  },
};
