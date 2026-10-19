import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, ти зараз в шахті ⛏️! Зачекай поки повернешся'
const STILL_BUSY_WITH_MINING_PATTERN = /ти зараз в шахті(?: \S+)?! Зачекай/u;

export const detectStillBusyWithMiningDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return STILL_BUSY_WITH_MINING_PATTERN.test(message);
  },
  type: BotsMessageType.STILL_BUSY_WITH_MINING,
};
