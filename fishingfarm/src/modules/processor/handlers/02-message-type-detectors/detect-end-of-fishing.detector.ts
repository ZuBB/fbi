import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const END_FISHING_MESSAGE_PREFIX = '🚣';
const END_FISHING_MESSAGE_SUFFIX = '💰';
const END_FISHING_MESSAGE_ACTION_TOKEN = 'здав';

// response-to-return-command
export const detectEndOfFishingDetector: MessageTypeDetector = {
  check: (message: string, _originalMessageType: string | null) => {
    const condition1 = message.startsWith(END_FISHING_MESSAGE_PREFIX);
    const condition2 = message.endsWith(END_FISHING_MESSAGE_SUFFIX);
    const condition3 = message.includes(END_FISHING_MESSAGE_ACTION_TOKEN);
    return condition1 && condition2 && condition3;
  },
  type: BotsMessageType.END_FISHING,
};
