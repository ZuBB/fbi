import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const PUSHED_TO_SHORE_PREFIX = 'Прибило до берега';

export const detectPushedToShoreDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(PUSHED_TO_SHORE_PREFIX);
  },
  type: BotsMessageType.PUSHED_TO_SHORE,
};
