import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GARDEN_IMPROVED_PREFIX = 'покращив грядку до рівня';
const GARDEN_IMPROVED_MESSAGE_TYPE = '🌱';

export const detectGardenImprovedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === GARDEN_IMPROVED_MESSAGE_TYPE &&
      message.startsWith(GARDEN_IMPROVED_PREFIX)
    );
  },
  type: BotsMessageType.GARDEN_IMPROVED,
};
