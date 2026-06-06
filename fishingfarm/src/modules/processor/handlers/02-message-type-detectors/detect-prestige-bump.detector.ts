import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const WELCOME_PREFIX = 'престиж';
const MESSAGE_TYPE = '⚠️';

export const detectPrestigeBumpDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === MESSAGE_TYPE && message.startsWith(WELCOME_PREFIX);
  },
  type: BotsMessageType.PRESTIGE_BUMP,
};
