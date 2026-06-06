import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const SHOVEL_IMPROVED_MESSAGE_TYPE = '⬆️';
const SHOVEL_IMPROVED_PREFIX = 'покращив Лопата до';

export const detectShovelImprovedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === SHOVEL_IMPROVED_MESSAGE_TYPE &&
      message.startsWith(SHOVEL_IMPROVED_PREFIX)
    );
  },
  type: BotsMessageType.SHOVEL_IMPROVED,
};
