import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const detectRodNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith('🎣');
  },
  type: BotsMessageType.ROD_ISNT_READY,
};
