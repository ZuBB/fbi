import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const GUILDS_BANK_DEPOSITED_TOKEN = 'хутра в банк гільдії';

export const detectGuildsBankDepositedDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message.includes(GUILDS_BANK_DEPOSITED_TOKEN);
  },
  type: BotsMessageType.GUILDS_BANK_DEPOSITED,
};
