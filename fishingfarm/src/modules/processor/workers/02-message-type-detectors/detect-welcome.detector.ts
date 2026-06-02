import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const WELCOME_PREFIX = 'ласкаво просимо на рибалку!';

export const detectWelcomeDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(WELCOME_PREFIX);
  },
  type: BotsMessageType.WELCOME,
};
