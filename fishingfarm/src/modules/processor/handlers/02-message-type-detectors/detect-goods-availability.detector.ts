import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE_TYPE = '🏪';
const MESSAGE_PREFIX = 'Базар:';

export const detectGoodsAvailabilityDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === MESSAGE_TYPE && message.startsWith(MESSAGE_PREFIX);
  },
  type: BotsMessageType.GOODS_AVAILABILITY,
};
