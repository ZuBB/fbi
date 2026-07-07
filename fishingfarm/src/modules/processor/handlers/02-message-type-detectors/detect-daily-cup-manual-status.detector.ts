import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE_TYPE = '🏆';
const MESSAGE_PREFIX = 'Турнір дня: ';

export const detectDailyCupManualStatusDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === MESSAGE_TYPE && message.startsWith(MESSAGE_PREFIX);
  },
  type: BotsMessageType.DAILY_CUP_MANUAL_STATUS,
};
