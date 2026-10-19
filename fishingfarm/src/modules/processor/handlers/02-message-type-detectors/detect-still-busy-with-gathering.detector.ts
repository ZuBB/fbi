import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, ти зараз в галявині! Зачекай поки повернешся'
// '@gazdazubb, ти зараз збираєш 🌿! Зачекай поки повернешся' (older wording)
const STILL_BUSY_WITH_GATHERING_PATTERN =
  /ти зараз (?:в галявині|збираєш)(?: \S+)?! Зачекай/u;

export const detectStillBusyWithGatheringDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return STILL_BUSY_WITH_GATHERING_PATTERN.test(message);
  },
  type: BotsMessageType.STILL_BUSY_WITH_GATHERING,
};
