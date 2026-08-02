import { and, asc, eq, gte, lt } from 'drizzle-orm';

import type { AppDatabase } from '../infra/db/client.js';
import {
  deliveryAttempts,
  outgoingCommands,
  scheduledActions,
} from '../infra/db/schema.js';

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const SCHEDULE_ID_PREFIX = 'maintenance:';

export type OneTimeScheduleInspection = {
  planId: string;
  definitions: (typeof scheduledActions.$inferSelect)[];
  deliveries: (typeof outgoingCommands.$inferSelect)[];
  attempts: Array<{
    actionId: string | null;
    message: string;
    attempt: number;
    outcome: string;
    error: string | null;
    occurredAt: string;
  }>;
};

export const inspectOneTimeSchedule = (
  db: AppDatabase,
  planId: string,
): OneTimeScheduleInspection => {
  if (!ID_PATTERN.test(planId)) throw new Error(`Invalid plan id: ${planId}.`);
  const lower = `${SCHEDULE_ID_PREFIX}${planId}:`;
  const upper = `${lower}\uffff`;
  const definitions = db
    .select()
    .from(scheduledActions)
    .where(and(gte(scheduledActions.id, lower), lt(scheduledActions.id, upper)))
    .orderBy(asc(scheduledActions.next_run_at), asc(scheduledActions.id))
    .all();
  const deliveries = db
    .select()
    .from(outgoingCommands)
    .where(
      and(
        gte(outgoingCommands.origin_series_id, lower),
        lt(outgoingCommands.origin_series_id, upper),
      ),
    )
    .orderBy(asc(outgoingCommands.available_at), asc(outgoingCommands.id))
    .all();
  const attempts = db
    .select({
      actionId: outgoingCommands.origin_series_id,
      message: outgoingCommands.message,
      attempt: deliveryAttempts.attempt_number,
      outcome: deliveryAttempts.outcome,
      error: deliveryAttempts.error,
      occurredAt: deliveryAttempts.occurred_at,
    })
    .from(deliveryAttempts)
    .innerJoin(
      outgoingCommands,
      eq(deliveryAttempts.outgoing_command_id, outgoingCommands.id),
    )
    .where(
      and(
        gte(outgoingCommands.origin_series_id, lower),
        lt(outgoingCommands.origin_series_id, upper),
      ),
    )
    .orderBy(asc(deliveryAttempts.occurred_at), asc(deliveryAttempts.id))
    .all();

  return { planId, definitions, deliveries, attempts };
};
