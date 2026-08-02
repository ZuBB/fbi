import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { MESSAGE_TYPE_BY_MARKER } from '../_message-type-markers.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const detectByOriginalTypeDetector: MessageTypeDetector = {
  check: (_message: string, originalMessageType: string | null) => {
    const key = originalMessageType as keyof typeof MESSAGE_TYPE_BY_MARKER;
    const condition1 = !!originalMessageType;
    const condition2 = !!MESSAGE_TYPE_BY_MARKER[key];

    return condition1 && condition2;
  },
  type: (
    _message: string,
    originalMessageType: string | null,
  ): BotsMessageType => {
    const key = originalMessageType as keyof typeof MESSAGE_TYPE_BY_MARKER;
    return MESSAGE_TYPE_BY_MARKER[key];
  },
};
