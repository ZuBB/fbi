import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// One line per category at the end of the day, 22:00 UTC:
// '🏆 🐟 Рибалка: 🥇 @thirdfile — 157 (+50000💰) | 🥈 @linenmornings — 142 (+25000💰) | 🥉 …'
// '🏆 ⛏️ Робота: 🥇 @plainvale — 343 (+50000💰) | 🥈 …'
// The category emoji joins the 🏆 in the message type.
const CATEGORY_LINES: ReadonlyArray<readonly [string, string]> = [
  ['🏆 🐟', 'Рибалка: 🥇'],
  ['🏆 ⛏️', 'Робота: 🥇'],
];
// The guide's header; never seen in chat.
const GUIDE_MESSAGE_TYPE_PREFIX = '🏆 Підсумки дня';

export const detectDailyCupResultsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    !!messageType?.startsWith(GUIDE_MESSAGE_TYPE_PREFIX) ||
    CATEGORY_LINES.some(
      ([type, prefix]) => messageType === type && message.startsWith(prefix),
    ),
  type: BotsMessageType.DAILY_CUP_RESULTS,
};
