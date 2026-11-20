import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// One line per category at the end of the week, Monday 00:03 Kyiv time:
// '🏆🏆 Кубок тижня 🐟 Рибалка: 🥇 @gazdazubb — 4383 (+100000💰) | 🥈 …'
// '🏆🏆 Кубок тижня ⛏️ Робота: 🥇 @ortusss — 2778 (+100000💰) | 🥈 …'
const MESSAGE_TYPE = '🏆🏆';
const PREFIX = 'Кубок тижня';

export const detectWeeklyCupResultsDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) =>
    messageType === MESSAGE_TYPE && message.startsWith(PREFIX),
  type: BotsMessageType.WEEKLY_CUP_RESULTS,
};
