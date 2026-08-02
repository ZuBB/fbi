import { and, gte, lt } from 'drizzle-orm';

import type { AppDatabase } from '../infra/db/client.js';
import { scheduledActions } from '../infra/db/schema.js';
import { runtimeConfig } from '../shared/config/runtime.js';

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const EXPLICIT_OFFSET_PATTERN = /(?:Z|[+-]\d{2}:\d{2})$/;
const SCHEDULE_ID_PREFIX = 'maintenance:';
const MILLISECONDS_PER_SECOND = 1_000;
const ONCE_VALUE = 'once';
const OMIT_STALE_VALUE = 'omit-stale';
const IMMEDIATE_VALUE = 'immediate';
const ACTIVE_VALUE = 'active';

export type OneTimeScheduleBatch = {
  id: string;
  at: string;
  intervalSeconds: number;
  commands: string[];
  filler?: string;
};

export type OneTimeSchedulePlan = {
  version: 1;
  id: string;
  batches: OneTimeScheduleBatch[];
};

export type ExpandedScheduleAction = {
  id: string;
  planId: string;
  batchId: string;
  at: Date;
  message: string;
};

const planIdBounds = (planId: string): { lower: string; upper: string } => {
  const lower = `${SCHEDULE_ID_PREFIX}${planId}:`;
  return { lower, upper: `${lower}\uffff` };
};

const requireRecord = (
  value: unknown,
  label: string,
): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
};

const requireId = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new Error(`${label} must match ${ID_PATTERN}.`);
  }
  return value;
};

const requireCommand = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label} must be a nonempty string.`);
  }
  return value.trim();
};

const requireTimestamp = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !EXPLICIT_OFFSET_PATTERN.test(value)) {
    throw new Error(
      `${label} must be an ISO timestamp with an explicit UTC offset.`,
    );
  }
  if (!Number.isFinite(Date.parse(value)))
    throw new Error(`${label} must be a valid timestamp.`);
  return value;
};

export const parseOneTimeSchedulePlan = (
  value: unknown,
): OneTimeSchedulePlan => {
  const plan = requireRecord(value, 'Plan');
  if (plan.version !== 1) throw new Error('Plan version must be 1.');
  const id = requireId(plan.id, 'Plan id');
  if (!Array.isArray(plan.batches) || plan.batches.length === 0) {
    throw new Error('Plan batches must be a nonempty array.');
  }

  const seenBatchIds = new Set<string>();
  const batches = plan.batches.map((input, index): OneTimeScheduleBatch => {
    const batch = requireRecord(input, `Batch ${index + 1}`);
    const batchId = requireId(batch.id, `Batch ${index + 1} id`);
    if (seenBatchIds.has(batchId))
      throw new Error(`Duplicate batch id: ${batchId}.`);
    seenBatchIds.add(batchId);
    if (
      !Number.isInteger(batch.intervalSeconds) ||
      (batch.intervalSeconds as number) < 1
    ) {
      throw new Error(
        `Batch ${batchId} intervalSeconds must be a positive integer.`,
      );
    }
    if (!Array.isArray(batch.commands) || batch.commands.length === 0) {
      throw new Error(`Batch ${batchId} commands must be a nonempty array.`);
    }
    return {
      id: batchId,
      at: requireTimestamp(batch.at, `Batch ${batchId} at`),
      intervalSeconds: batch.intervalSeconds as number,
      commands: batch.commands.map((command, commandIndex): string =>
        requireCommand(command, `Batch ${batchId} command ${commandIndex + 1}`),
      ),
      ...(batch.filler === undefined
        ? {}
        : { filler: requireCommand(batch.filler, `Batch ${batchId} filler`) }),
    };
  });

  return { version: 1, id, batches };
};

export const expandOneTimeSchedule = (
  plan: OneTimeSchedulePlan,
  now = new Date(),
): ExpandedScheduleAction[] => {
  const actions: ExpandedScheduleAction[] = [];
  for (const batch of plan.batches) {
    const messages = batch.commands.flatMap((command, index): string[] =>
      index > 0 && batch.filler ? [batch.filler, command] : [command],
    );
    const startMs = Date.parse(batch.at);
    for (const [index, message] of messages.entries()) {
      const at = new Date(
        startMs + index * batch.intervalSeconds * MILLISECONDS_PER_SECOND,
      );
      if (at.getTime() <= now.getTime()) {
        throw new Error(
          `Scheduled action is not in the future: ${batch.id} at ${at.toISOString()}.`,
        );
      }
      actions.push({
        id: `${SCHEDULE_ID_PREFIX}${plan.id}:${batch.id}:${index + 1}`,
        planId: plan.id,
        batchId: batch.id,
        at,
        message,
      });
    }
  }
  return actions.toSorted(
    (left, right): number => left.at.getTime() - right.at.getTime(),
  );
};

export const importOneTimeSchedule = (
  db: AppDatabase,
  input: unknown,
  now = new Date(),
): ExpandedScheduleAction[] => {
  const plan = parseOneTimeSchedulePlan(input);
  const actions = expandOneTimeSchedule(plan, now);
  const bounds = planIdBounds(plan.id);

  db.transaction(
    (tx): void => {
      const existing = tx
        .select({ id: scheduledActions.id })
        .from(scheduledActions)
        .where(
          and(
            gte(scheduledActions.id, bounds.lower),
            lt(scheduledActions.id, bounds.upper),
          ),
        )
        .limit(1)
        .get();
      if (existing)
        throw new Error(
          `Plan ${plan.id} was already imported (${existing.id}).`,
        );

      tx.insert(scheduledActions)
        .values(
          actions.map((action): typeof scheduledActions.$inferInsert => ({
            id: action.id,
            channel: runtimeConfig.chatter.channelUsername,
            message: action.message,
            schedule_type: ONCE_VALUE,
            next_run_at: action.at.toISOString(),
            missed_policy: OMIT_STALE_VALUE,
          })),
        )
        .run();

      const persisted = tx
        .select()
        .from(scheduledActions)
        .where(
          and(
            gte(scheduledActions.id, bounds.lower),
            lt(scheduledActions.id, bounds.upper),
          ),
        )
        .all();
      const matches =
        persisted.length === actions.length &&
        actions.every((action) =>
          persisted.some(
            (row) =>
              row.id === action.id &&
              row.message === action.message &&
              row.next_run_at === action.at.toISOString() &&
              row.status === ACTIVE_VALUE,
          ),
        );
      if (!matches)
        throw new Error(
          `Plan ${plan.id} failed transactional read-back verification.`,
        );
    },
    { behavior: IMMEDIATE_VALUE },
  );

  return actions;
};
