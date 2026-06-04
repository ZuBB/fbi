import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGE_TYPE = '🏆';
const PREFIX = '🎣';
const SUFFIX = '💰)';

export const detectAchievementsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === MESSAGE_TYPE &&
      message.startsWith(PREFIX) &&
      message.endsWith(SUFFIX)
    );
  },
  type: BotsMessageType.ACHIEVEMENTS,
};
