import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const CANCELLED_TYPE = '❌';
// '❌ @plainvale відмінив дейлі квест. Можеш взяти інший — !дейлі'
const DAILY_QUEST_CANCELLED =
  'відмінив дейлі квест. Можеш взяти інший — !дейлі';

export const detectDailyQuestCancelledDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === CANCELLED_TYPE && message === DAILY_QUEST_CANCELLED;
  },
  type: BotsMessageType.DAILY_QUEST_CANCELLED,
};

// '❌ @gazdazubb відмінив квест з пляшки. Лови рибу — знайдеш нову! 🍾'
// Every other '❌' reply keeps the type the bare marker used to give it,
// including a wrong fishing-police answer ('неправильно! Спробуй через 5
// хвилин.').
export const detectBottleQuestCancelledDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return messageType === CANCELLED_TYPE;
  },
  type: BotsMessageType.BOTTLE_QUEST_CANCELLED,
};
