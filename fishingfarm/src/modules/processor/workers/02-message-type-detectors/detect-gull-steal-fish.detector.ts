import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GULL_STEAL_FISH_PREFIX = '🦅 Чайка вкрала';

export const detectGullStealFishDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(GULL_STEAL_FISH_PREFIX);
  },
  type: BotsMessageType.GULL_STEAL_FISH,
};
