import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const PRESTIGE_BUMP_PATTERN = /^ПРЕСТИЖ \d+!/u;
const MESSAGE_TYPE = '🌟';

export const detectPrestigeBumpDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === MESSAGE_TYPE && PRESTIGE_BUMP_PATTERN.test(message);
  },
  type: BotsMessageType.PRESTIGE_BUMP,
};
