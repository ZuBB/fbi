import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const REQURRYING_QUEST_IN_PREFIX = 'наступна історія через';

export const detectRequrryingQuestInDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(REQURRYING_QUEST_IN_PREFIX);
  },
  type: BotsMessageType.REQURRYING_QUEST_IN,
};
