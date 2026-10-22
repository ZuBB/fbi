import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '💰 @gazdazubb: 105000 хутро (зароблено: 47216658, витрачено: 53137367)'
const FUR_BALANCE_MARKER = '💰';
const FUR_BALANCE_PATTERN = /^\d+ хутро \(зароблено: \d+, витрачено: \d+\)$/u;

export const detectFurBalanceDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null) => {
    return (
      messageType === FUR_BALANCE_MARKER && FUR_BALANCE_PATTERN.test(message)
    );
  },
  type: BotsMessageType.FUR_BALANCE,
};
