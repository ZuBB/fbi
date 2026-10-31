import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const WISH_TYPE = '🌙';
// '🌙 @gazdazubb загадав бажання місяцю… +68💰!'
const WISH_MADE_PREFIX = 'загадав бажання місяцю';
// '🌙 @gazdazubb, ти вже загадував бажання сьогодні. Повертайся завтра! ✨'
const WISH_ALREADY_MADE =
  'ти вже загадував бажання сьогодні. Повертайся завтра! ✨';

// The game also posts '🌙 Раз на день загадай бажання місяцю — !бажання…'
// to everyone; it matches neither text. What a wish brings varies.
export const detectWishMadeDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === WISH_TYPE && message.startsWith(WISH_MADE_PREFIX);
  },
  type: BotsMessageType.WISH_MADE,
};

export const detectWishAlreadyMadeDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return messageType === WISH_TYPE && message === WISH_ALREADY_MADE;
  },
  type: BotsMessageType.WISH_ALREADY_MADE,
};
