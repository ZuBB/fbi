import type { CommandExecutionRow } from '../../infra/db/schema.js';

export type ClockUpdate = {
  pausedMs: number;
  lastTickAt: string;
};

// Time spent in a scheduler pause does not count toward a reply timeout.
export const tickExecutionClock = (
  execution: Pick<CommandExecutionRow, 'paused_ms' | 'last_tick_at'>,
  now: Date,
  paused: boolean,
): ClockUpdate => {
  const lastTickMs = execution.last_tick_at
    ? Date.parse(execution.last_tick_at)
    : now.getTime();
  const elapsedMs = Math.max(0, now.getTime() - lastTickMs);

  return {
    pausedMs: execution.paused_ms + (paused ? elapsedMs : 0),
    lastTickAt: now.toISOString(),
  };
};

export const replyDeadline = (
  execution: Pick<CommandExecutionRow, 'timeout_ms'>,
  attemptAt: string,
  pausedMs: number,
): Date => new Date(Date.parse(attemptAt) + execution.timeout_ms + pausedMs);
