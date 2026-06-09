import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGES = [
  'вудка як нова! Тепер точно буде клювати 🎣',
  'рибки відпочили і готові клювати! Закидайте вудки 🎣',
  'рибки нагодовані і щасливі! Тепер ваша черга ловити 🐠',
  'кавка випита, бадьорість на максимумі! Ловімо рибу ☕',
]

export const detectAfterRestartDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MESSAGES.some((msg) => message === msg);
  },
  type: BotsMessageType.APP_RESTARTED,
};
