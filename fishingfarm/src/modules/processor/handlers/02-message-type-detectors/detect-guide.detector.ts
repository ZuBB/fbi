import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GUIDE_PREFIX = '📖';
const GUIDE_SUFFIX = ':';

export const detectGuideDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(GUIDE_PREFIX) && message.endsWith(GUIDE_SUFFIX);
  },
  type: BotsMessageType.GUIDE,
};
