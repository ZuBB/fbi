import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const LEVEL_TOKEN = 'Lv.';
const XP_TOKEN = 'xp) |';

export const detectProfileResponseDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    const condition1 = message.includes(LEVEL_TOKEN);
    const condition2 = message.includes(XP_TOKEN);

    return condition1 && condition2;
  },
  type: BotsMessageType.PROFILE,
};
