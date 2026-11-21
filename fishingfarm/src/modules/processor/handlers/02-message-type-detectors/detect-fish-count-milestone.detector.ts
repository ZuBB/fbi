import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// EXAMPLES:
// '🏆 @dusk_rue, 1,000 риб! ТИСЯЧНИК! +10000💰 +2000xp'
// '🏆 @dusk_rue, 10 риб спіймано! Гарний початок! +200💰 +50xp'
// '🏆 @ortusss, 10 fish caught! Good start! +200💰 +50xp'

const MESSAGE_TYPE = '🏆';
// `\b` treats Cyrillic letters as non-word characters, so the word end is a
// lookahead instead.
const MILESTONE_PATTERN = /^[\d,]+ (?:риб|fish)(?!\p{L})/u;

export const detectFishCountMilestoneDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === MESSAGE_TYPE && MILESTONE_PATTERN.test(message),
  type: BotsMessageType.FISH_COUNT_MILESTONE,
};
