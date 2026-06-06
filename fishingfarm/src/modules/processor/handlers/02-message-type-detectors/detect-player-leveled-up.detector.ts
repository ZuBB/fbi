import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const PLAYER_LEVELED_UP_MESSAGE_TYPE = '⬆️';
const PLAYER_LEVELED_UP_PREFIX = 'досяг рівня';

export const detectPlayerLeveledUpDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === PLAYER_LEVELED_UP_MESSAGE_TYPE &&
      message.startsWith(PLAYER_LEVELED_UP_PREFIX)
    );
  },
  type: BotsMessageType.PLAYER_LEVELED_UP,
};
