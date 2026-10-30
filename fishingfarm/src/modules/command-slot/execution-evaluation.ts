import { and, eq } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import {
  outgoingCommands,
  type CommandExecutionRow,
  type OutgoingCommandRow,
  type OutgoingCommandStatus,
} from '../../infra/db/schema.js';
import type { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { commands } from '../../shared/protocol/commands/commands.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import {
  RESEND_CUTOFF_MS,
  RESEND_WINDOW_CLOSED_REASON,
} from '../scheduler/scheduler.utils.js';
import {
  ResultReason,
  type CommandRequest,
  type CommandResult,
} from './command-result.js';
import { replyDeadline } from './execution-clock.js';
import type { ReplyMatch, ReplyMatcher } from './reply-matcher.js';

type Evaluation =
  | { result: CommandResult; deadline: null }
  | { result: null; deadline: Date };

type EvaluationInput = {
  db: AppDatabase;
  execution: CommandExecutionRow;
  matcher: ReplyMatcher;
  now: Date;
  outbox: OutgoingCommandRow;
  pausedMs: number;
};

const PENDING: OutgoingCommandStatus = 'pending';
const SENDING: OutgoingCommandStatus = 'sending';
const SENT: OutgoingCommandStatus = 'sent';
const DELIVERY_UNKNOWN: OutgoingCommandStatus = 'delivery_unknown';
const REDELIVERING: OutgoingCommandStatus = 'redelivering';
const EXPIRED: OutgoingCommandStatus = 'expired';

const failure = (
  input: EvaluationInput,
  reason: ResultReason,
  detail?: string,
): Evaluation => ({
  deadline: null,
  result: {
    ok: false,
    executionId: input.execution.id,
    command: input.execution.command_id as Commands,
    request: requestOf(input),
    reason,
    outcome: null,
    detail,
  },
});

const expirePending = (input: EvaluationInput): Evaluation => {
  const expiresAt = input.outbox.expires_at
    ? new Date(input.outbox.expires_at)
    : null;

  if (!expiresAt || expiresAt > input.now) {
    return { result: null, deadline: expiresAt ?? input.now };
  }

  // The sender may claim the row at the same moment; only one update wins.
  const expired = input.db
    .update(outgoingCommands)
    .set({ status: EXPIRED })
    .where(
      and(
        eq(outgoingCommands.id, input.outbox.id),
        eq(outgoingCommands.status, PENDING),
      ),
    )
    .run().changes;

  return expired > 0
    ? failure(input, ResultReason.NotSent, EXPIRED)
    : { result: null, deadline: input.now };
};

const requestOf = (input: EvaluationInput): CommandRequest =>
  JSON.parse(input.execution.request) as CommandRequest;

const sentWithoutReply = (
  input: EvaluationInput,
  delivered: boolean,
): Evaluation => {
  if (!delivered) {
    return failure(input, ResultReason.Uncertain);
  }

  return {
    deadline: null,
    result: {
      ok: true,
      executionId: input.execution.id,
      command: input.execution.command_id as Commands,
      request: requestOf(input),
      outcome: CommandOutcome.Sent,
    },
  };
};

const fromMatch = (input: EvaluationInput, match: ReplyMatch): Evaluation => {
  const command = input.execution.command_id as Commands;
  const reply =
    commands[command].replies![match.reply.type as BotsMessageType]!;
  const base = {
    executionId: input.execution.id,
    command,
    request: requestOf(input),
    messageId: match.reply.message_id,
    observedAt: match.reply.occurred_at,
  };

  if (reply.ok && !match.ambiguous) {
    return {
      deadline: null,
      result: { ...base, ok: true, outcome: reply.outcome },
    };
  }

  return {
    deadline: null,
    result: {
      ...base,
      ok: false,
      outcome: reply.outcome,
      reason: match.ambiguous ? ResultReason.Ambiguous : ResultReason.Refused,
    },
  };
};

const fromReply = (input: EvaluationInput, attemptAt: string): Evaluation => {
  const definition = commands[input.execution.command_id as Commands];
  const delivered = input.outbox.status === SENT;

  if (!definition.replies) {
    return sentWithoutReply(input, delivered);
  }

  // A resent command may be answered for its first attempt, before the resend.
  const match = input.matcher.findReply(
    input.execution.player_id,
    definition,
    input.outbox.first_attempt_at ?? attemptAt,
  );

  if (match) {
    return fromMatch(input, match);
  }

  if (!delivered) {
    return failure(
      input,
      ResultReason.Uncertain,
      input.outbox.last_error ?? undefined,
    );
  }

  const deadline = replyDeadline(input.execution, attemptAt, input.pausedMs);

  return input.now >= deadline
    ? failure(input, ResultReason.Timeout)
    : { result: null, deadline };
};

// The twitch process resends the command; once no resend can start any more,
// the row is left unknown even if that process stopped claiming.
const awaitRedelivery = (
  input: EvaluationInput,
  attemptAt: string,
): Evaluation => {
  const cutoff = new Date(
    Date.parse(input.outbox.first_attempt_at ?? attemptAt) + RESEND_CUTOFF_MS,
  );

  if (input.now < cutoff) {
    return { result: null, deadline: cutoff };
  }

  // The sender may claim the row at the same moment; only one update wins.
  const abandoned = input.db
    .update(outgoingCommands)
    .set({ status: DELIVERY_UNKNOWN, last_error: RESEND_WINDOW_CLOSED_REASON })
    .where(
      and(
        eq(outgoingCommands.id, input.outbox.id),
        eq(outgoingCommands.status, REDELIVERING),
      ),
    )
    .run().changes;

  if (abandoned === 0) {
    return { result: null, deadline: input.now };
  }

  return fromReply(
    {
      ...input,
      outbox: {
        ...input.outbox,
        status: DELIVERY_UNKNOWN,
        last_error: RESEND_WINDOW_CLOSED_REASON,
      },
    },
    attemptAt,
  );
};

export const evaluateExecution = (input: EvaluationInput): Evaluation => {
  const attemptAt =
    input.outbox.last_attempt_at ??
    input.outbox.sent_at ??
    input.execution.created_at;

  const { status } = input.outbox;

  if (status === PENDING) {
    return expirePending(input);
  }

  if (status === SENDING) {
    const deadline = replyDeadline(input.execution, attemptAt, input.pausedMs);

    return input.now >= deadline
      ? failure(input, ResultReason.Uncertain, SENDING)
      : { result: null, deadline };
  }

  if (status === SENT || status === DELIVERY_UNKNOWN) {
    return fromReply(input, attemptAt);
  }

  if (status === REDELIVERING) {
    return awaitRedelivery(input, attemptAt);
  }

  return failure(input, ResultReason.NotSent, status);
};
