import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const FISH_MESSAGE_TYPE = '🎣';
const CAUGHT_FISH_PREFIX = 'зловив ';
const RARE_FISH_TOKEN = 'Рідкісна риба!';

export const detectCaughtFishRegularDetector: MessageTypeDetector = {
  check: (message, originalMessageType) => {
    return (
      originalMessageType === FISH_MESSAGE_TYPE &&
      message.startsWith(CAUGHT_FISH_PREFIX) &&
      !message.includes(RARE_FISH_TOKEN)
    );
  },
  type: BotsMessageType.CAUGHT_FISH_REGULAR,
};
