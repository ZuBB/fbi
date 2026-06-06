import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_CUP_RESULTS_MESSAGE_TYPE_PREFIX = '🏆 Підсумки дня';

export const detectDailyCupResultsDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(DAILY_CUP_RESULTS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.DAILY_CUP_RESULTS,
};
