import { closeDatabase } from '../infra/db/index.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import {
  initializeLogging,
  runtimeConfig,
  shutdownLogging,
} from '../shared/index.js';
import { inspectOneTimeSchedule } from './one-time-schedule-inspection.js';

const ARGUMENTS_START_INDEX = 2;
const OPTION_SEPARATOR_VALUE = '--';
const planId = Bun.argv
  .slice(ARGUMENTS_START_INDEX)
  .find((argument): boolean => argument !== OPTION_SEPARATOR_VALUE);
if (!planId)
  throw new Error('Usage: bun run maintenance:schedule:inspect -- <plan-id>');

await initializeLogging({});
console.log(`Maintenance inspection cwd: ${process.cwd()}`);
console.log(`Maintenance inspection environment: ${runtimeConfig.env}`);
console.log(`Maintenance inspection sqlite: ${runtimeConfig.sqlite.filePath}`);
const db = await prepareRuntimeDatabase();

try {
  const result = inspectOneTimeSchedule(db, planId);
  console.log(
    `Plan ${planId}: ${result.definitions.length} definitions, ${result.deliveries.length} deliveries, ${result.attempts.length} attempts`,
  );
  for (const row of result.definitions) {
    console.log(
      `DEFINITION ${row.next_run_at} ${row.status} ${row.id} ${row.message}`,
    );
  }
  for (const row of result.deliveries) {
    console.log(
      `DELIVERY ${row.available_at ?? '-'} ${row.status} out:${row.id} ${row.origin_series_id ?? '-'} ${row.message}${row.rejection_reason ? ` rejection=${row.rejection_reason}` : ''}${row.last_error ? ` error=${row.last_error}` : ''}`,
    );
  }
  for (const row of result.attempts) {
    console.log(
      `ATTEMPT ${row.occurredAt} ${row.outcome} #${row.attempt} ${row.actionId ?? '-'} ${row.message}${row.error ? ` error=${row.error}` : ''}`,
    );
  }
} finally {
  closeDatabase(db);
  await shutdownLogging();
}
