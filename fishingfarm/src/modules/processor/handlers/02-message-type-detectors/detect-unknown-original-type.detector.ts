import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const detectUnknownOriginalTypeDetector: MessageTypeDetector = {
  check: (_message: string, originalMessageType: string | null) => {
    return !!originalMessageType;
  },
  type: BotsMessageType.UNKNOWN_TYPE,
};
