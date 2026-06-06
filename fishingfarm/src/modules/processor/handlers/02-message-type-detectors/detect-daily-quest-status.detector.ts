import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_QUEST_OPTIONS_SUFFIX = '(відмінити: !дейлі відмінити)';

export const detectDailyQuestStatusDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith(DAILY_QUEST_OPTIONS_SUFFIX);
  },
  type: BotsMessageType.DAILY_QUEST_STATUS,
};
