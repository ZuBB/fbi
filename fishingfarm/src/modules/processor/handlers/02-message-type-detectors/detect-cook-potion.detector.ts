import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';
import { endsWithCookCommand } from './detect-cook-command.js';

const COOK_POTION_MESSAGE_TYPE = '🧪';

export const detectCookPotionDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === COOK_POTION_MESSAGE_TYPE && endsWithCookCommand(message),
  type: BotsMessageType.COOK_POTION,
};
