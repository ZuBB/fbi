import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// NOTE: might be buggy
const DAILY_CUP_STATUS_MESSAGE_TYPE_PREFIX = '🏆 Турнір дня';

export const detectDailyCupStatusDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(DAILY_CUP_STATUS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.DAILY_CUP_STATUS,
};
