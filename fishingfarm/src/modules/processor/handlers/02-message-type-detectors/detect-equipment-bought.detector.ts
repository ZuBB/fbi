import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

export const detectEquipmentBoughtDetector: MessageTypeDetector = {
  check: (message) =>
    /^\s*купив\s+(?:🎣|👑|🎩|🥾|👖|🪑|🧤|🗡️|🪶|💍)/u.test(message),
  type: BotsMessageType.EQUIPMENT_BOUGHT,
};
