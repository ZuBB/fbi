import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MINING_PROGRESS_REGEX = /^копає\.\.\. \d+ хв/u;

export const detectMiningProgressDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MINING_PROGRESS_REGEX.test(message);
  },
  type: BotsMessageType.MINING_PROGRESS,
};
