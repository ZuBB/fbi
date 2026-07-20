import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const MISSED_POLICE_TOKENS = [
  'проігнорував інспектора!',
  'Записано в протокол',
];

export const detectPoliceCheckMissedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null): boolean => (
    messageType === '🚨' && MISSED_POLICE_TOKENS.every((token) => message.includes(token))
  ),
  type: BotsMessageType.POLICE_CHECK_MISSED,
};
