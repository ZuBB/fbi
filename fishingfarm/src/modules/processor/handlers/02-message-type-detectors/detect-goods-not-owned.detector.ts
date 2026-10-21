import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@papagelu, у вас немає цього товару!'
const GOODS_NOT_OWNED_MESSAGE = 'у вас немає цього товару!';

export const detectGoodsNotOwnedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === GOODS_NOT_OWNED_MESSAGE;
  },
  type: BotsMessageType.GOODS_NOT_OWNED,
};
