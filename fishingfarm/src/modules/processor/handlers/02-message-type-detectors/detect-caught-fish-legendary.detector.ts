import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const LEGENDARY_FISH_MESSAGE_TYPE = '🎣✨';

export const detectCaughtFishLegendaryDetector: MessageTypeDetector = {
  check: (_message, originalMessageType) =>
    originalMessageType === LEGENDARY_FISH_MESSAGE_TYPE,
  type: BotsMessageType.CAUGHT_FISH_LEGENDARY,
};
