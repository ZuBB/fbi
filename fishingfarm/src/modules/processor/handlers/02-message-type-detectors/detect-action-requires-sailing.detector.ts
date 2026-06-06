import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ACTION_REQUIRES_SAILING_MESSAGE = 'ти не на воді! Напиши !виплисти 🚣';

export const detectActionRequiresSailingDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === ACTION_REQUIRES_SAILING_MESSAGE;
  },
  type: BotsMessageType.ACTION_REQUIRES_SAILING,
};
