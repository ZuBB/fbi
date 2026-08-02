import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MESSAGES = [
  'на хвильку відійду — треба полагодити вудку!',
  'рибки кажуть що їм треба перерва. Скоро повернусь!',
  'пішов годувати рибок, одну хвилинку...',
  'перерва на каву для рибалок! Зараз буду.',
  'йой, в акваріумі треба терміново поміняти воду! Зараз повернусь...',
  'акваріум потребує прибирання! Швидко повернусь!',
  'хтось залишив кран відкритим у акваріумі! Біжу виправляти...',
];

export const detectOnRestartDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return MESSAGES.some((msg) => message === msg);
  },
  type: BotsMessageType.APP_RESTARTING,
};
