import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ADHOC_QUEST_STATUS_MESSAGE_TYPE = '📜';
const ADHOC_QUEST_STATUS_SUFFIX = '(відмінити: !квест відмінити)';

export const detectAdhocQuestStatusDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === ADHOC_QUEST_STATUS_MESSAGE_TYPE &&
      message.endsWith(ADHOC_QUEST_STATUS_SUFFIX)
    );
  },
  type: BotsMessageType.BOTTLE_QUEST_STATUS,
};
