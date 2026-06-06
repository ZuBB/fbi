import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const STILL_MINING_PREFIX = 'ти вже в шахті!';

export const detectStillMiningDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(STILL_MINING_PREFIX);
  },
  type: BotsMessageType.ALREADY_MINING,
};
