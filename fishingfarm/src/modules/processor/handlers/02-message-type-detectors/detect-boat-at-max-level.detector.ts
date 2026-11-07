import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@thirdfile, Твій човен вже максимального рівня! 🏴‍☠️'
const BOAT_AT_MAX_LEVEL_PREFIX = 'Твій човен вже максимального рівня!';

export const detectBoatAtMaxLevelDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(BOAT_AT_MAX_LEVEL_PREFIX);
  },
  type: BotsMessageType.BOAT_AT_MAX_LEVEL,
};
