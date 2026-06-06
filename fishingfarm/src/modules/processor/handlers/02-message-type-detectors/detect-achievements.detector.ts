import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLE: "отримав досягнення 🎣Новачок! +50💰 🎉",

const MESSAGE_TYPE = '🏆';
const INCLUDES = 'отримав досягнення';
// const PREFIX = '🎣';
// const SUFFIX = '💰)';

export const detectAchievementsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === MESSAGE_TYPE &&
      message.includes(INCLUDES)
    );
  },
  type: BotsMessageType.ACHIEVEMENTS,
};
