import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const REPOSITION_MARKER = 'переміщується';
const MESSAGE_TYPE_STRING = '⚓';

export const detectRepositionToScoutedLocationDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      message.includes(REPOSITION_MARKER) && messageType === MESSAGE_TYPE_STRING
    );
  },
  type: BotsMessageType.REPOSITION,
};
