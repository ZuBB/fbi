import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '💰 @ortusss продав на базар 🪻Лаванда x5 за 540💰 (108💰/шт)'
const GOODS_SOLD_MARKER = '💰';
const GOODS_SOLD_PREFIX = 'продав на базар ';

export const detectGoodsSoldDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === GOODS_SOLD_MARKER && message.startsWith(GOODS_SOLD_PREFIX)
    );
  },
  type: BotsMessageType.GOODS_SOLD,
};
