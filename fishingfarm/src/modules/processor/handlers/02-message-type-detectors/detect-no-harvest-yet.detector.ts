import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const NO_HARVEST_YET_PREFIX = 'ще не дозріло!';

export const detectNoHarvestYetDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(NO_HARVEST_YET_PREFIX);
  },
  type: BotsMessageType.NO_HARVEST_YET,
};
