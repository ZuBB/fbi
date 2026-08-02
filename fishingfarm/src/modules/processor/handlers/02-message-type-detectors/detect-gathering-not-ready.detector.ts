import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GATHERING_NOT_READY_PREFIX = 'серп відпочиває! Зачекай';

export const detectGatheringNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(GATHERING_NOT_READY_PREFIX);
  },
  type: BotsMessageType.GATHERING_NOT_READY,
};
