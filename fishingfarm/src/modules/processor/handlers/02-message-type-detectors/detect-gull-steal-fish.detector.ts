import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GULL_STEAL_FISH_MESSAGE = 'Нахабна птиця! 😤';
const GULL_STEAL_FISH_MESSAGE_TYPE_PREFIX = '🦅';

export const detectGullStealFishDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      message.includes(GULL_STEAL_FISH_MESSAGE) &&
      !!messageType?.startsWith(GULL_STEAL_FISH_MESSAGE_TYPE_PREFIX)
    );
  },
  type: BotsMessageType.GULL_STEAL_FISH,
};
