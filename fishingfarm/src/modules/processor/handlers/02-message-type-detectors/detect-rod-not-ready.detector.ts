import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const FISHING_ROD_ICON = '🎣';


export const detectRodNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.endsWith(FISHING_ROD_ICON);
  },
  type: BotsMessageType.ROD_NOT_READY,
};
