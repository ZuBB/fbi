import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ROBBERY_BUSTED_MESSAGE_TYPE = '🚨';
const ROBBERY_BUSTED_TOKENS = [
  'спробував вкрасти хутро у',
  'але ПОПАВСЯ',
];

export const detectRobberyBustedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === ROBBERY_BUSTED_MESSAGE_TYPE &&
      ROBBERY_BUSTED_TOKENS.every((token) => message.includes(token))
    );
  },
  type: BotsMessageType.ROBBERY_BUSTED,
};
