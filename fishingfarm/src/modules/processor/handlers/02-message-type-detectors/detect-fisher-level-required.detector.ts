import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, Потрібен рівень рибака 8!'
const FISHER_LEVEL_REQUIRED_PATTERN = /^Потрібен рівень рибака \d+!$/u;

export const detectFisherLevelRequiredDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return FISHER_LEVEL_REQUIRED_PATTERN.test(message);
  },
  type: BotsMessageType.FISHER_LEVEL_REQUIRED,
};
