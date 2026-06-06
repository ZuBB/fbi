import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const BOAT_IMPROVED_MESSAGE_TYPE = '⬆️🚢';
const BOAT_IMPROVED_PREFIX = 'покращив човен до рівня';

export const detectBoatImprovedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === BOAT_IMPROVED_MESSAGE_TYPE &&
      message.startsWith(BOAT_IMPROVED_PREFIX)
    );
  },
  type: BotsMessageType.BOAT_IMPROVED,
};
