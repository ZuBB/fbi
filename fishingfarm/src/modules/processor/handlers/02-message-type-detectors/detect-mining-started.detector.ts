import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_STARTED_REGEX = /^пішов у шахту на \d+ хв/u;

export const detectMiningStartedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MINING_STARTED_REGEX.test(message);
  },
  type: BotsMessageType.MINING_STARTED,
};
