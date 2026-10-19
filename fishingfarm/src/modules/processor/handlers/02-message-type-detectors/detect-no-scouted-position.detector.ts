import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, немає знайдених позицій! Спочатку !розвідка'
const NO_SCOUTED_POSITION_PREFIX = 'немає знайдених позицій!';

export const detectNoScoutedPositionDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(NO_SCOUTED_POSITION_PREFIX);
  },
  type: BotsMessageType.NO_SCOUTED_POSITION,
};
