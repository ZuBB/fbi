import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const THIS_TITULUS_ALREADYGONE_PREFIX = 'цей титул щойно перекупили';

export const detectThisTitulusAlreadyGoneDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(THIS_TITULUS_ALREADYGONE_PREFIX);
  },
  type: BotsMessageType.THIS_TITULUS_ALREADY_GONE,
};

