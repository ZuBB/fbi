import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, ти вже на галявині! ~47 хв залишилось 🌿'
const STILL_GATHERING_PREFIX = 'ти вже на галявині!';

export const detectStillGatheringDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(STILL_GATHERING_PREFIX);
  },
  type: BotsMessageType.ALREADY_GATHERING,
};
