import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const SICKLE_IMPROVED_MESSAGE_TYPE = '⬆️';
const SICKLE_IMPROVED_PREFIX = 'покращив Серп до';

export const detectSickleImprovedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === SICKLE_IMPROVED_MESSAGE_TYPE &&
      message.startsWith(SICKLE_IMPROVED_PREFIX)
    );
  },
  type: BotsMessageType.SICKLE_IMPROVED,
};
