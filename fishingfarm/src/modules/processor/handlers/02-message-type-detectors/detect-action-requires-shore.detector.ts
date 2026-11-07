import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const ACTION_REQUIRES_SHORE_PREFIXES = [
  // '@gazdazubb, спочатку повернись на берег! 🚣'
  'спочатку повернись на берег!',
  // '@thirdfile, не можна покращувати човен у морі! Спочатку !повернутись 🚣'
  'не можна покращувати човен у морі!',
];

export const detectActionRequiresShoreDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return ACTION_REQUIRES_SHORE_PREFIXES.some((prefix) =>
      message.startsWith(prefix),
    );
  },
  type: BotsMessageType.ACTION_REQUIRES_SHORE,
};
