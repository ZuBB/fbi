import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, ти вже отримав бонус сьогодні! Приходь завтра 🌅'
const DAILY_BONUS_ALREADY_CLAIMED =
  'ти вже отримав бонус сьогодні! Приходь завтра 🌅';

export const detectDailyBonusAlreadyClaimedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === DAILY_BONUS_ALREADY_CLAIMED;
  },
  type: BotsMessageType.DAILY_BONUS_ALREADY_CLAIMED,
};
