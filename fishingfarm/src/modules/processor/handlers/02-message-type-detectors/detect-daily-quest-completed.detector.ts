import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_QUEST_COMPLETED_PREFIX = '📋✅';

export const detectDailyQuestCompletedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith(DAILY_QUEST_COMPLETED_PREFIX);
  },
  type: BotsMessageType.DAILY_QUEST_COMPLETED,
};
