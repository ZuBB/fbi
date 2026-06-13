import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_RETURNED_PREFIX = 'повернувся з шахти!';

export const detectMiningReturnedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(MINING_RETURNED_PREFIX);
  },
  type: BotsMessageType.MINING_RETURNED,
};
