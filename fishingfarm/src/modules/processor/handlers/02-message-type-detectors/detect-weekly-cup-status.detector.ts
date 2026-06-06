import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const WEEKLY_CUP_STATUS_MESSAGE_TYPE_PREFIX = '🏆 Кубок тижня: 🥇';

export const detectWeeklyCupStatusDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(WEEKLY_CUP_STATUS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.TOP_XP_EARNERS,
};
