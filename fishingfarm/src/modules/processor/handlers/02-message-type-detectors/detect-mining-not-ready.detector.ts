import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_NOT_READY_PREFIX = 'лопата відпочиває! Зачекай';

export const detectMiningNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(MINING_NOT_READY_PREFIX);
  },
  type: BotsMessageType.MINING_NOT_READY,
};
