import type { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import type { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';

export type CommandRequest = {
  command: Commands;
  // The scouted spot a relocation was meant for.
  candidateId?: string;
  // Exact chat text for a manual command; registered commands use their own.
  text?: string;
  // Words after a registered command's text, such as a sale's item and quantity.
  args?: string[];
  // Overrides the drill's delivery mode for this command.
  delivery?: DeliveryMode;
};

export enum ResultReason {
  // The command never left: expired, skipped, rejected, cancelled, or withdrawn.
  NotSent = 'not-sent',
  // Sent, but no typed reply arrived in time.
  Timeout = 'timeout',
  // The connection failed mid-send; the game may or may not have it.
  Uncertain = 'uncertain',
  // A reply arrived, but a command typed by hand could have caused it.
  Ambiguous = 'ambiguous',
  // The game answered with a recognized "no".
  Refused = 'refused',
}

export type CommandEvidence = {
  messageId: string;
  observedAt: string;
};

export type CommandResult =
  | ({
      ok: true;
      executionId: string;
      command: Commands;
      request: CommandRequest;
      outcome: CommandOutcome;
    } & Partial<CommandEvidence>)
  | ({
      ok: false;
      executionId: string;
      command: Commands;
      request: CommandRequest;
      reason: ResultReason;
      outcome: CommandOutcome | null;
      detail?: string;
    } & Partial<CommandEvidence>);
