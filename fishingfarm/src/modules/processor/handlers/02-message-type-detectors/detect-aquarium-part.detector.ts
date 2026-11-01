import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLE: "🏛️ (2/3) 🐟стандарт: 🐍Трясовинний змій, ✦ЕП: 🐠Тропічний Окунь, …"

const AQUARIUM_MESSAGE_TYPE = '🏛️';
const PART_PATTERN = /^\(\d+\/\d+\)\s/u;

export const detectAquariumPartDetector: MessageTypeDetector = {
  check: (message, messageType) =>
    messageType === AQUARIUM_MESSAGE_TYPE && PART_PATTERN.test(message),
  type: BotsMessageType.AQUARIUM_PART,
};
