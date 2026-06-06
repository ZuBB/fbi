import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const SEED_PLANTED_MESSAGE_TYPE = '🌱';
const SEED_PLANTED_MESSAGE_PREFIX = 'посадив';

export const detectSeedPlantedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === SEED_PLANTED_MESSAGE_TYPE &&
      message.startsWith(SEED_PLANTED_MESSAGE_PREFIX)
    );
  },
  type: BotsMessageType.SEED_PLANTED,
};
