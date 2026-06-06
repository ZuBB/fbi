import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const HINT_FROM_STRANGER_MESSAGE_TYPE_PREFIX = '🧓';

export const detectHintFromStrangerDetector: MessageTypeDetector = {
  check: (_message: string, messageType: string | null) => {
    return !!messageType?.startsWith(HINT_FROM_STRANGER_MESSAGE_TYPE_PREFIX);
  },
  type: BotsMessageType.HINT_FROM_STRANGER,
};
