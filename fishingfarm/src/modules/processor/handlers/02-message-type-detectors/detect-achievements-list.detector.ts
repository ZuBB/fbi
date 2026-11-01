import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLE: "🏆 @gazdazubb: 🎣Титан(15k🐟) 💎Корона(5k💎) ⛏️Гномій цар(500⛏️) 💰Мідас(50M💰)"

const MESSAGE_TYPE = '🏆';
const ANNOUNCEMENT = 'отримав досягнення';
// One tier: an emoji, its title, then the threshold and its unit emoji.
const ENTRY = String.raw`\p{Extended_Pictographic}️?[^()]*\([\d.]+[kM]?[^\s\d()]+\)`;
const ACHIEVEMENTS_LIST_PATTERN = new RegExp(
  String.raw`^${ENTRY}(?:\s+${ENTRY})*$`,
  'u',
);

export const detectAchievementsListDetector: MessageTypeDetector = {
  check: (message, messageType) =>
    messageType === MESSAGE_TYPE &&
    !message.includes(ANNOUNCEMENT) &&
    ACHIEVEMENTS_LIST_PATTERN.test(message),
  type: BotsMessageType.ACHIEVEMENTS_LIST,
};
