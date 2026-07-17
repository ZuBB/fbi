import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const POTION_COOKED_MESSAGE_TYPE = '🧪';
const POTION_COOKED_PREFIX = 'зварив Зілля';

export const detectPotionCookedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === POTION_COOKED_MESSAGE_TYPE &&
    message.startsWith(POTION_COOKED_PREFIX),
  type: BotsMessageType.POTION_COOKED,
};
