import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const TOP_XP_EARNERS_MESSAGE_TYPE_PREFIX = '🏆 Топ рибаків';

export const detectTopXpEarnersDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(TOP_XP_EARNERS_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.TOP_XP_EARNERS,
};
