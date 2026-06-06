import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ROBBERY_NOT_READY_SUFFIX = 'перед наступною крадіжкою!';

export const detectRobberyNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith(ROBBERY_NOT_READY_SUFFIX);
  },
  type: BotsMessageType.ROBBERY_NOT_READY,
};
