import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, спочатку повернись на берег! 🚣'
const ACTION_REQUIRES_SHORE_PREFIX = 'спочатку повернись на берег!';

export const detectActionRequiresShoreDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(ACTION_REQUIRES_SHORE_PREFIX);
  },
  type: BotsMessageType.ACTION_REQUIRES_SHORE,
};
