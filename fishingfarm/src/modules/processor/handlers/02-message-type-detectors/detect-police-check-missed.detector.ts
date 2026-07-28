import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const POLICE_ALERT_ICON = '🚨';


const MISSED_POLICE_TOKENS = [
  'проігнорував інспектора!',
  'Записано в протокол',
];

export const detectPoliceCheckMissedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null): boolean => (
    messageType === POLICE_ALERT_ICON && MISSED_POLICE_TOKENS.every((token) => message.includes(token))
  ),
  type: BotsMessageType.POLICE_CHECK_MISSED,
};
