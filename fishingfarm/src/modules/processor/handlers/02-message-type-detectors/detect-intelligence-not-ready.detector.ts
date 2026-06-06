import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const INTELLIGENCE_NOT_READY_SUFFIX = 'перед наступною розвідкою';
const INTELLIGENCE_NOT_READY_SUFFIX_WITH_EXCLAMATION = `${INTELLIGENCE_NOT_READY_SUFFIX}!`;

export const detectIntelligenceNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return (
      message.endsWith(INTELLIGENCE_NOT_READY_SUFFIX) ||
      message.endsWith(INTELLIGENCE_NOT_READY_SUFFIX_WITH_EXCLAMATION)
    );
  },
  type: BotsMessageType.INTELLIGENCE_NOT_READY,
};
