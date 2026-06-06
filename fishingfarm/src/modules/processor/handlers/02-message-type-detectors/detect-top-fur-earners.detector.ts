import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const TOP_FUR_EARNERS_PREFIX = 'Топ хутро';

export const detectTopFurEarnersDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(TOP_FUR_EARNERS_PREFIX);
  },
  type: BotsMessageType.TOP_FUR_EARNERS,
};
