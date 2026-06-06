import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// TODO: this need to be tested
const STILL_BUSY_WITH_GATHERING_TOKEN = 'ти зараз збираєш! Зачекай';

export const detectStillBusyWithGatheringDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(STILL_BUSY_WITH_GATHERING_TOKEN);
  },
  type: BotsMessageType.STILL_BUSY_WITH_GATHERING,
};
