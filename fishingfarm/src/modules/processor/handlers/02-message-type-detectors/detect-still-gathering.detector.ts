import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const STILL_GATHERING_PREFIX = 'ти вже в шахті!';

export const detectStillGatheringDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(STILL_GATHERING_PREFIX);
  },
  type: BotsMessageType.ALREADY_GATHERING,
};
