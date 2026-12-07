import { randomUUID } from 'node:crypto';

import { and, eq, isNotNull } from 'drizzle-orm';

import {
  ObservationsRepository,
  type AppDatabase,
} from '../../infra/db/index.js';
import {
  commandExecutions,
  outgoingCommands,
  type CommandExecutionRow,
  type OutgoingCommandRow,
} from '../../infra/db/schema.js';
import {
  commands,
  type Commands,
} from '../../shared/protocol/commands/commands.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { parseOutgoingId } from '../scheduler/scheduler.utils.js';
import type { CommandRequest, CommandResult } from './command-result.js';
import { tickExecutionClock } from './execution-clock.js';
import { evaluateExecution } from './execution-evaluation.js';
import { ReplyMatcher } from './reply-matcher.js';

export type SettledExecution = {
  runId: string | null;
  result: CommandResult;
};

export type SlotState = {
  busy: boolean;
  // When the pending command should be checked again.
  deadline: Date | null;
  settled: SettledExecution | null;
};

type CommandSlotOptions = {
  channel: string;
  db: AppDatabase;
  // Every command is recorded as skipped instead of sent.
  dryRun: boolean;
  scheduler: MessageScheduler;
  // Commands recorded as skipped, from SKIP_COMMAND_SENDING_COMMANDS.
  skipCommandIds?: ReadonlySet<Commands>;
};

// An unsent command older than this is never delivered.
const OUTBOX_TTL_MS = 30_000;
const PENDING_STATUS = 'pending';
const SETTLED_STATUS = 'settled';
const CANCELLED_STATUS = 'cancelled';
const REDELIVERING_STATUS = 'redelivering';
const DELIVERY_UNKNOWN_STATUS = 'delivery_unknown';
const WITHDRAWN_REASON = 'withdrawn while waiting for a resend';
const EXECUTION_OCCURRENCE_PREFIX = 'execution:';

const IDLE: SlotState = { busy: false, deadline: null, settled: null };

export class CommandSlot {
  private readonly matcher: ReplyMatcher;

  constructor(private readonly options: CommandSlotOptions) {
    this.matcher = new ReplyMatcher(
      options.db,
      new ObservationsRepository(options.db),
    );
  }

  pending(playerId: string): CommandExecutionRow | null {
    return (
      this.options.db
        .select()
        .from(commandExecutions)
        .where(
          and(
            eq(commandExecutions.player_id, playerId),
            eq(commandExecutions.status, PENDING_STATUS),
          ),
        )
        .get() ?? null
    );
  }

  issue(options: {
    playerId: string;
    runId: string | null;
    request: CommandRequest;
    timeoutMs: number;
    now: Date;
  }): string {
    const { now, playerId, request, runId, timeoutMs } = options;
    const definition = commands[request.command];
    const skip =
      this.options.dryRun ||
      definition.skipCommandSending === true ||
      this.options.skipCommandIds?.has(request.command) === true;
    const executionId = randomUUID();

    this.options.db.transaction((): void => {
      const queued = this.options.scheduler.urgent.appendMessage({
        channel: this.options.channel,
        message:
          request.text ?? [definition.text, ...(request.args ?? [])].join(' '),
        skipCommandSending: skip,
        originOccurrenceId: `${EXECUTION_OCCURRENCE_PREFIX}${executionId}`,
        playerId,
        executionId,
        expiresAt: new Date(now.getTime() + OUTBOX_TTL_MS),
        deliveryMode: request.delivery,
      });
      const outgoingId = parseOutgoingId(queued);

      if (!outgoingId) {
        throw new Error(`Command slot needs a durable outbox row: ${queued}`);
      }

      this.options.db
        .insert(commandExecutions)
        .values({
          id: executionId,
          player_id: playerId,
          run_id: runId,
          command_id: request.command,
          request: JSON.stringify(request),
          outgoing_id: outgoingId,
          timeout_ms: timeoutMs,
          last_tick_at: now.toISOString(),
          created_at: now.toISOString(),
        })
        .run();
    });

    return executionId;
  }

  settle(playerId: string, now: Date, paused: boolean): SlotState {
    const execution = this.pending(playerId);

    if (!execution) {
      return IDLE;
    }

    const clock = tickExecutionClock(execution, now, paused);
    const outbox = this.readOutbox(execution);

    this.options.db
      .update(commandExecutions)
      .set({ paused_ms: clock.pausedMs, last_tick_at: clock.lastTickAt })
      .where(eq(commandExecutions.id, execution.id))
      .run();

    const evaluation = evaluateExecution({
      db: this.options.db,
      execution,
      matcher: this.matcher,
      now,
      outbox,
      pausedMs: clock.pausedMs,
    });

    if (!evaluation.result) {
      return { busy: true, deadline: evaluation.deadline, settled: null };
    }

    return {
      busy: false,
      deadline: null,
      settled: this.finish(execution, evaluation.result, now),
    };
  }

  // Stopping a run takes back its command if it has not been sent yet.
  withdraw(playerId: string, runId: string | null, now: Date): boolean {
    const execution = this.pending(playerId);

    if (!execution || (runId !== null && execution.run_id !== runId)) {
      return false;
    }

    const cancelled = this.options.db
      .update(outgoingCommands)
      .set({ status: CANCELLED_STATUS })
      .where(
        and(
          eq(outgoingCommands.id, execution.outgoing_id),
          eq(outgoingCommands.status, PENDING_STATUS),
        ),
      )
      .run().changes;
    const abandoned = this.options.db
      .update(outgoingCommands)
      .set({ status: DELIVERY_UNKNOWN_STATUS, last_error: WITHDRAWN_REASON })
      .where(
        and(
          eq(outgoingCommands.id, execution.outgoing_id),
          eq(outgoingCommands.status, REDELIVERING_STATUS),
        ),
      )
      .run().changes;

    return cancelled + abandoned > 0 && !this.settle(playerId, now, false).busy;
  }

  // Unsent commands from a previous process never go out. One waiting for a
  // resend may have landed, so it is left unknown instead of cancelled.
  withdrawUnsent(): number {
    const cancelled = this.options.db
      .update(outgoingCommands)
      .set({ status: CANCELLED_STATUS })
      .where(
        and(
          eq(outgoingCommands.status, PENDING_STATUS),
          isNotNull(outgoingCommands.execution_id),
        ),
      )
      .run().changes;
    const abandoned = this.options.db
      .update(outgoingCommands)
      .set({ status: DELIVERY_UNKNOWN_STATUS, last_error: WITHDRAWN_REASON })
      .where(
        and(
          eq(outgoingCommands.status, REDELIVERING_STATUS),
          isNotNull(outgoingCommands.execution_id),
        ),
      )
      .run().changes;

    return cancelled + abandoned;
  }

  // Forgets the pending command without handing its result to any run, for one
  // sent into an outage that no reply will ever answer.
  abandon(playerId: string, now: Date): boolean {
    const execution = this.pending(playerId);

    if (!execution) {
      return false;
    }

    this.options.db
      .update(outgoingCommands)
      .set({ status: CANCELLED_STATUS })
      .where(
        and(
          eq(outgoingCommands.id, execution.outgoing_id),
          eq(outgoingCommands.status, PENDING_STATUS),
        ),
      )
      .run();
    this.options.db
      .update(commandExecutions)
      .set({
        status: SETTLED_STATUS,
        delivered: 1,
        settled_at: now.toISOString(),
      })
      .where(eq(commandExecutions.id, execution.id))
      .run();

    return true;
  }

  markDelivered(executionId: string): void {
    this.options.db
      .update(commandExecutions)
      .set({ delivered: 1 })
      .where(eq(commandExecutions.id, executionId))
      .run();
  }

  private readOutbox(execution: CommandExecutionRow): OutgoingCommandRow {
    const outbox = this.options.db
      .select()
      .from(outgoingCommands)
      .where(eq(outgoingCommands.id, execution.outgoing_id))
      .get();

    if (!outbox) {
      throw new Error(`Outbox row disappeared for ${execution.id}`);
    }

    return outbox;
  }

  private finish(
    execution: CommandExecutionRow,
    result: CommandResult,
    now: Date,
  ): SettledExecution {
    this.options.db
      .update(commandExecutions)
      .set({
        status: SETTLED_STATUS,
        result: JSON.stringify(result),
        settled_at: now.toISOString(),
      })
      .where(
        and(
          eq(commandExecutions.id, execution.id),
          eq(commandExecutions.status, PENDING_STATUS),
        ),
      )
      .run();

    return { runId: execution.run_id, result };
  }
}
