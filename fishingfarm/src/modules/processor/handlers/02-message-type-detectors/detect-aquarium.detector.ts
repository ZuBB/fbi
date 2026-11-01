import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLE: "🏛️ @gazdazubb 🐟стандарт 41/45 | ✦ЕП 24/24 | 🏮ліхтарі 5/5"

const AQUARIUM_MESSAGE_TYPE = '🏛️';

// Keep behind the part detector: the numbered parts share this marker.
export const detectAquariumDetector: MessageTypeDetector = {
  check: (_message, messageType) => messageType === AQUARIUM_MESSAGE_TYPE,
  type: BotsMessageType.AQUARIUM,
};
