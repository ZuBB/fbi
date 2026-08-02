import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const FISH_MESSAGE_TYPE = '🎣';
const RARE_FISH_TOKEN = 'Рідкісна риба!';

export const detectCaughtFishRareDetector: MessageTypeDetector = {
  check: (message, originalMessageType) => {
    return (
      originalMessageType === FISH_MESSAGE_TYPE &&
      message.includes(RARE_FISH_TOKEN)
    );
  },
  type: BotsMessageType.CAUGHT_FISH_RARE,
};
