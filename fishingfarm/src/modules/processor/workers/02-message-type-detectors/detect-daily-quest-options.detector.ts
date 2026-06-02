import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_QUEST_OPTIONS_PREFIX = '📋 Дейлі квести';
const DAILY_QUEST_OPTIONS_SUFFIX = '!дейлі <number>';

export const detectDailyQuestOptionsDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      message.startsWith(DAILY_QUEST_OPTIONS_PREFIX) &&
      message.endsWith(DAILY_QUEST_OPTIONS_SUFFIX)
    );
  },
  type: BotsMessageType.DAILY_QUEST_OPTIONS,
};
