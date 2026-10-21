import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, невідомий товар!'
const GOODS_UNKNOWN_MESSAGE = 'невідомий товар!';

export const detectGoodsUnknownDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === GOODS_UNKNOWN_MESSAGE;
  },
  type: BotsMessageType.GOODS_UNKNOWN,
};
