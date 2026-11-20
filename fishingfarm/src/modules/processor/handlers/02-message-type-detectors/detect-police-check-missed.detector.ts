import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const POLICE_ALERT_ICON = '🚨';

// A missed check, worded by how many came before it:
// '🚨 @P не пред'явив документи! Попередження! 🚫🎣'
// '🚨 @P не пройшов перевірку! Інспектор запам'ятав 🚫🎣'
// '🚨 @P проігнорував інспектора! Записано в протокол 📋🎣'
const MISSED_POLICE_TOKENS = [
  ["не пред'явив документи!", 'Попередження!'],
  ['не пройшов перевірку!', "Інспектор запам'ятав"],
  ['проігнорував інспектора!', 'Записано в протокол'],
];

export const detectPoliceCheckMissedDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null): boolean =>
    messageType === POLICE_ALERT_ICON &&
    MISSED_POLICE_TOKENS.some((tokens) =>
      tokens.every((token) => message.includes(token)),
    ),
  type: BotsMessageType.POLICE_CHECK_MISSED,
};
