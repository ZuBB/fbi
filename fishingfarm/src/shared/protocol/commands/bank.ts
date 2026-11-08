import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome, refused } from './command-outcome.js';

// One deposit at a time per player. The game answers every '💎' reply with
// the same type; the world reads the deposit from its text. At sea every bank
// command is refused at once, so none of them holds the slot until its reply
// timeout there.
export enum BankCommands {
  // Shows the offer, the running deposit, or that it is ready.
  STATUS = 'bank-status',
  // Takes the amount and 'лок' as arguments.
  DEPOSIT = 'bank-deposit',
  WITHDRAW = 'bank-withdraw',
}

// The last argument of a deposit: locked, at 5% for 10 hours.
export const LOCKED_DEPOSIT = 'лок';

export const commands: Record<BankCommands, CommandDefinition> = {
  [BankCommands.STATUS]: {
    id: BankCommands.STATUS,
    text: 'вклад',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BANK_DEPOSIT]: accepted(CommandOutcome.Answered),
      [BotsMessageType.BANK_ONLY_ASHORE]: refused(CommandOutcome.NotAtShore),
    },
  },
  [BankCommands.DEPOSIT]: {
    id: BankCommands.DEPOSIT,
    text: 'вклад',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BANK_DEPOSIT]: accepted(CommandOutcome.Deposited),
      [BotsMessageType.BANK_DEPOSIT_EXISTS]: refused(
        CommandOutcome.DepositExists,
      ),
      [BotsMessageType.BANK_WITHDRAWAL_COOLDOWN]: refused(
        CommandOutcome.BankCooldown,
      ),
      [BotsMessageType.BANK_ONLY_ASHORE]: refused(CommandOutcome.NotAtShore),
    },
  },
  [BankCommands.WITHDRAW]: {
    id: BankCommands.WITHDRAW,
    text: 'вклад забрати',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.BANK_DEPOSIT]: accepted(CommandOutcome.Withdrawn),
      [BotsMessageType.BANK_NO_DEPOSIT]: refused(CommandOutcome.NoDeposit),
      [BotsMessageType.BANK_ONLY_ASHORE]: refused(CommandOutcome.NotAtShore),
    },
  },
};
