import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '🌟⭐ @gazdazubb ПОКРАЩЕНИЙ ПРЕСТИЖ 1! ⭐ | -1★ звичайного престижу | Бонуси:
// +6% хутро, +6% XP, +2% рідкісність | Відкрито: 🕳️ Безодня, нові зілля 🎉'
const MESSAGE_TYPE = '🌟⭐';
const EXTENDED_PRESTIGE_BUMP_PATTERN = /^ПОКРАЩЕНИЙ ПРЕСТИЖ \d+!/u;

export const detectExtendedPrestigeBumpDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === MESSAGE_TYPE &&
    EXTENDED_PRESTIGE_BUMP_PATTERN.test(message),
  type: BotsMessageType.EXTENDED_PRESTIGE_BUMP,
};
