import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, у тебе немає активного квесту!', the answer to 'дейлі
// відмінити' with no daily quest taken. The bottle quest's answer differs:
// 'у тебе немає активного квесту. Лови рибу — шанс знайти пляшку…'.
const DAILY_QUEST_NOT_ACTIVE = 'у тебе немає активного квесту!';

export const detectDailyQuestNotActiveDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === DAILY_QUEST_NOT_ACTIVE;
  },
  type: BotsMessageType.DAILY_QUEST_NOT_ACTIVE,
};
