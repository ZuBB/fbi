import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅'
const DAILY_QUEST_ALREADY_COMPLETED =
  'ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅';

export const detectDailyQuestAlreadyCompletedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === DAILY_QUEST_ALREADY_COMPLETED;
  },
  type: BotsMessageType.DAILY_QUEST_ALREADY_COMPLETED,
};
