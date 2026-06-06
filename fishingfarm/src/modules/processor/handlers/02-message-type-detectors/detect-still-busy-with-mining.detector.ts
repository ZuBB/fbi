import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const STILL_BUSY_WITH_MINING_TOKEN = 'ти зараз в шахті! Зачекай';

export const detectStillBusyWithMiningDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(STILL_BUSY_WITH_MINING_TOKEN);
  },
  type: BotsMessageType.STILL_BUSY_WITH_MINING,
};
