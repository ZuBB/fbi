import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// A tier unlocked in any category of `досягнення` (🎣 💎 ⛵ ⛏️ 🌿 🧪 🦑 📜 ⭐ 💰);
// each category moves on its own. The fish-count milestones are a separate line.
// EXAMPLES:
// '🏆 @thirdfile отримав досягнення 🦑Воїн! +500💰 🎉'
// '🏆 @linenmornings отримав досягнення ⛏️Геолог! +2000💰 🎉 | +10% рідкісних на 2г'
// '🏆 @gazdazubb отримав досягнення 🌿Мудрець! +12000💰 🎉 | 2x XP на 24г'
// '🏆 @andrew_ochych earned achievement ⛵Sailor! +50💰 🎉'

const MESSAGE_TYPE = '🏆';
const UNLOCKED = ['отримав досягнення', 'earned achievement'];

export const detectAchievementsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === MESSAGE_TYPE &&
    UNLOCKED.some((phrase) => message.includes(phrase)),
  type: BotsMessageType.ACHIEVEMENTS,
};
