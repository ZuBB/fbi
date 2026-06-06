import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const BOAT_DETAILS_SUFFIX = '!човен покращити';

export const detectBoatDetailsDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith(BOAT_DETAILS_SUFFIX);
  },
  type: BotsMessageType.BOAT_DETAILS,
};
