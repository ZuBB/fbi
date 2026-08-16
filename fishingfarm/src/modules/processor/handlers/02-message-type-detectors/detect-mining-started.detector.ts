import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_MARKERS = new Set(['⛏️', '💎⛏️']);
const MINING_STARTED_REGEX = /^пішов у шахту на(?: \S+)? хв/u;

export const detectMiningStartedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      !!messageType &&
      MINING_MARKERS.has(messageType) &&
      MINING_STARTED_REGEX.test(message)
    );
  },
  type: BotsMessageType.MINING_STARTED,
};
