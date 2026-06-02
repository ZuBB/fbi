import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_QUEST_CONFIRMED_TOKEN = 'взяв дейлі квест:';

export const detectDailyQuestConfirmedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(DAILY_QUEST_CONFIRMED_TOKEN);
  },
  type: BotsMessageType.DAILY_QUEST_CONFIRMED,
};
