import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MEAL_COOKED_MESSAGE_TYPES = new Set(['🥕', '🍲', '🥗', '🌶', '🎃']);
const MEAL_COOKED_PREFIX = 'зварив';
const POTION_TOKEN = /зілля/iu;

export const detectMealCookedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    const normalizedMessageType = messageType?.replaceAll('\uFE0F', '') ?? '';

    return (
      MEAL_COOKED_MESSAGE_TYPES.has(normalizedMessageType) &&
      message.startsWith(MEAL_COOKED_PREFIX) &&
      !POTION_TOKEN.test(message)
    );
  },
  type: BotsMessageType.MEAL_COOKED,
};
