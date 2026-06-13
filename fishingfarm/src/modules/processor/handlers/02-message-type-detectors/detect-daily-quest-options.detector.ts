import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const DAILY_QUEST_TYPE = '📋';
const DAILY_QUEST_OPTIONS_PREFIX = 'Дейлі квести';
const DAILY_QUEST_OPTIONS_SUFFIX = '!дейлі <номер>';

export const detectDailyQuestOptionsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === DAILY_QUEST_TYPE &&
      message.startsWith(DAILY_QUEST_OPTIONS_PREFIX) &&
      message.endsWith(DAILY_QUEST_OPTIONS_SUFFIX)
    );
  },
  type: BotsMessageType.DAILY_QUEST_OPTIONS,
};
