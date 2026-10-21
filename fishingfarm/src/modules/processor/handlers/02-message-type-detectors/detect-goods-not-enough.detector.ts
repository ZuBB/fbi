import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@papagelu, у вас тільки 1 шт!'
const GOODS_NOT_ENOUGH_PATTERN = /^у вас тільки \d+ шт!$/u;

export const detectGoodsNotEnoughDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return GOODS_NOT_ENOUGH_PATTERN.test(message);
  },
  type: BotsMessageType.GOODS_NOT_ENOUGH,
};
