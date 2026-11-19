import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const BAD_CATCH_MARKER = '🎣💀';
// '🎣💀 @p витягнув проклятий якір! Вудка зламалась — кулдаун рибалки x2! ⚓💀'
const ROD_PENALTY_PATTERN = /кулдаун|cooldown/iu;

// Mutes share the marker, so only the cooldown wording tells this one apart.
export const detectFishingRodPenaltyDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === BAD_CATCH_MARKER && ROD_PENALTY_PATTERN.test(message),
  type: BotsMessageType.FISHING_ROD_PENALTY,
};
