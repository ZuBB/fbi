import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '🚣 @gazdazubb повернувся з порожнім човном! Наступного разу пощастить 😅'
const RETURN_WITH_EMPTY_BOAT_PREFIX = 'повернувся з порожнім човном!';

export const detectReturnWithEmptyBoatDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(RETURN_WITH_EMPTY_BOAT_PREFIX);
  },
  type: BotsMessageType.RETURN_FROM_FISHING,
};
