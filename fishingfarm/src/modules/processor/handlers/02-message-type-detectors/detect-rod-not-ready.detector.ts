import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@gazdazubb, вудка ще сохне! Зачекай 1хв 16с 🎣'
const ROD_NOT_READY_PREFIX = 'вудка ще сохне! Зачекай';

export const detectRodNotReadyDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(ROD_NOT_READY_PREFIX);
  },
  type: BotsMessageType.ROD_NOT_READY,
};
