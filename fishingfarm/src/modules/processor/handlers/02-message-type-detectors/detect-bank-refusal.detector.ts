import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// '@thirdfile, у вас вже є депозит!'
const DEPOSIT_EXISTS = 'у вас вже є депозит!';
// '@ortusss, у вас немає депозиту!'
const NO_DEPOSIT = 'у вас немає депозиту!';
// '@gazdazubb, банк працює тільки на березі!'
const ONLY_ASHORE = 'банк працює тільки на березі!';
// '@gazdazubb, зачекайте 1г 59хв після зняття вкладу!', or '… 26хв …'
const WITHDRAWAL_COOLDOWN_PATTERN =
  /^зачекайте (?:\d+г )?\d+хв після зняття вкладу!$/u;

// The bank's refusals carry no '💎', unlike its other replies.
export const detectBankDepositExistsDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === DEPOSIT_EXISTS;
  },
  type: BotsMessageType.BANK_DEPOSIT_EXISTS,
};

export const detectBankNoDepositDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === NO_DEPOSIT;
  },
  type: BotsMessageType.BANK_NO_DEPOSIT,
};

export const detectBankWithdrawalCooldownDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return WITHDRAWAL_COOLDOWN_PATTERN.test(message);
  },
  type: BotsMessageType.BANK_WITHDRAWAL_COOLDOWN,
};

export const detectBankOnlyAshoreDetector: MessageTypeDetector = {
  check: (message: string, _messageType: string | null) => {
    return message === ONLY_ASHORE;
  },
  type: BotsMessageType.BANK_ONLY_ASHORE,
};
