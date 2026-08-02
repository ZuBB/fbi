import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const EPIC_FISH_MESSAGE_TYPE = '🎣🔥';

export const detectCaughtFishEpicDetector: MessageTypeDetector = {
  check: (_message, originalMessageType) =>
    originalMessageType === EPIC_FISH_MESSAGE_TYPE,
  type: BotsMessageType.CAUGHT_FISH_EPIC,
};
