import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const BOAT_DETAILS_SUFFIX_CASE1 = '!човен покращити';
const BOAT_DETAILS_SUFFIX_CASE2 = 'MAX 🏴‍☠️';

export const detectBoatDetailsDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      message.endsWith(BOAT_DETAILS_SUFFIX_CASE1) ||
      message.endsWith(BOAT_DETAILS_SUFFIX_CASE2)
    );
  },
  type: BotsMessageType.BOAT_DETAILS,
};
