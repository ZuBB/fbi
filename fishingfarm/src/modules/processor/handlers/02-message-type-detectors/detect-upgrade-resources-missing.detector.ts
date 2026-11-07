import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@dusk_rue, Не вистачає ресурсів! 🪵дерево: 0/40, 💎бурштин: 0/3'
// The home says it differently: 'не вистачає ресурсів: 🪨камінь: 52/60 🏠'.
const UPGRADE_RESOURCES_MISSING_PREFIX = 'Не вистачає ресурсів!';

export const detectUpgradeResourcesMissingDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.startsWith(UPGRADE_RESOURCES_MISSING_PREFIX);
  },
  type: BotsMessageType.UPGRADE_RESOURCES_MISSING,
};
