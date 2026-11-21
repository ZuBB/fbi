import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '🌟 @dusk_rue виконав свою частку тижневого квесту! !тиждень щоб забрати'
const SHARE_DONE_TYPE = '🌟';
const SHARE_DONE_PREFIX = 'виконав свою частку тижневого квесту!';
// '🌍🎁 @dusk_rue забрав нагороду тижневого квесту: +6606💰!'
const REWARD_CLAIMED_TYPE = '🌍🎁';
const REWARD_CLAIMED_PREFIX = 'забрав нагороду тижневого квесту';

export const detectWeeklyQuestShareDoneDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === SHARE_DONE_TYPE && message.startsWith(SHARE_DONE_PREFIX),
  type: BotsMessageType.WEEKLY_QUEST_SHARE_DONE,
};

export const detectWeeklyQuestRewardClaimedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === REWARD_CLAIMED_TYPE &&
    message.startsWith(REWARD_CLAIMED_PREFIX),
  type: BotsMessageType.WEEKLY_QUEST_REWARD_CLAIMED,
};
